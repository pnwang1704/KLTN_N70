import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import { Category } from './entities/category.entity';
import { Topping } from './entities/topping.entity';
import { Product, ProductSizeItem, ProductToppingItem } from './entities/product.entity';
import { BranchProductAvailability } from './entities/branch-product-availability.entity';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import { SEED_CATEGORIES, SEED_TOPPINGS, SEED_PRODUCTS, SeedProductItem } from './seed-data';

@Injectable()
export class ProductService implements OnModuleInit {
  private readonly logger = new Logger(ProductService.name);

  constructor(
    @InjectRepository(Category)
    private readonly categoryRepo: Repository<Category>,
    @InjectRepository(Topping)
    private readonly toppingRepo: Repository<Topping>,
    @InjectRepository(Product)
    private readonly productRepo: Repository<Product>,
    @InjectRepository(BranchProductAvailability)
    private readonly branchAvailabilityRepo: Repository<BranchProductAvailability>,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  async onModuleInit() {
    try {
      await this.seedInitialData();
    } catch (error: any) {
      this.logger.error(`Error during ProductService auto-seed: ${error?.message || error}`);
    }
  }

  private resolveLocalAssetPath(relativePath: string): string | null {
    const cleanRel = relativePath.replace(/^\/+/, ''); // e.g. 'products/tra-sua-tran-chau.jpg'
    const baseName = path.basename(cleanRel);
    const candidates = [
      path.resolve(process.cwd(), 'assets', cleanRel),
      path.resolve(process.cwd(), 'assets/products', baseName),
      path.resolve(__dirname, '../../assets', cleanRel),
      path.resolve(__dirname, '../../../assets', cleanRel),
      path.resolve(process.cwd(), '../../frontend/pos-web/public', cleanRel),
      path.resolve(__dirname, '../../../../frontend/pos-web/public', cleanRel),
    ];

    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  async resolveSeedImageToCloudinary(item: SeedProductItem): Promise<string> {
    if (item.imageUrl && item.imageUrl.includes('res.cloudinary.com')) {
      return item.imageUrl;
    }

    if (!this.cloudinaryService.isConfigured()) {
      return item.imageUrl;
    }

    const publicId = `product_${item.id.toLowerCase()}`;
    try {
      if (item.imageUrl.startsWith('/')) {
        const localFile = this.resolveLocalAssetPath(item.imageUrl);
        if (localFile) {
          const secureUrl = await this.cloudinaryService.uploadFromPathOrUrl(
            localFile,
            'pos_n70/products',
            publicId,
          );
          this.logger.log(`Uploaded local image for ${item.id} (${item.name}) -> ${secureUrl}`);
          return secureUrl;
        } else if (item.fallbackUrl) {
          const secureUrl = await this.cloudinaryService.uploadFromPathOrUrl(
            item.fallbackUrl,
            'pos_n70/products',
            publicId,
          );
          this.logger.log(`Uploaded fallback URL for ${item.id} (${item.name}) -> ${secureUrl}`);
          return secureUrl;
        }
      } else if (item.imageUrl.startsWith('http://') || item.imageUrl.startsWith('https://')) {
        const secureUrl = await this.cloudinaryService.uploadFromPathOrUrl(
          item.imageUrl,
          'pos_n70/products',
          publicId,
        );
        this.logger.log(`Uploaded remote image for ${item.id} (${item.name}) -> ${secureUrl}`);
        return secureUrl;
      }
    } catch (error: any) {
      this.logger.warn(
        `Could not upload seed image for ${item.id} to Cloudinary (${error?.message}). Using original URL.`,
      );
    }

    return item.imageUrl;
  }

  async seedInitialData(): Promise<{
    categoriesCount: number;
    toppingsCount: number;
    productsCount: number;
    cloudinaryUploadedCount: number;
  }> {
    // 1. Seed Categories
    const existingCategories = await this.categoryRepo.count();
    if (existingCategories === 0) {
      this.logger.log('Seeding default categories (C1..C4) into product_db...');
      await this.categoryRepo.save(
        SEED_CATEGORIES.map((c) => this.categoryRepo.create({ ...c, isActive: true })),
      );
    }

    // 2. Seed Toppings
    const existingToppings = await this.toppingRepo.count();
    if (existingToppings === 0) {
      this.logger.log('Seeding default toppings (T1..T8) into product_db...');
      await this.toppingRepo.save(
        SEED_TOPPINGS.map((t) => this.toppingRepo.create({ ...t, isActive: true })),
      );
    }

    // 3. Seed Products & Upload non-Cloudinary images if Cloudinary is configured
    let cloudinaryUploadedCount = 0;
    const existingProducts = await this.productRepo.find();
    const existingMap = new Map<string, Product>(existingProducts.map((p) => [p.id, p]));

    if (existingProducts.length === 0) {
      this.logger.log('Seeding 26 default products into product_db...');
      for (const item of SEED_PRODUCTS) {
        const resolvedImageUrl = await this.resolveSeedImageToCloudinary(item);
        if (resolvedImageUrl.includes('res.cloudinary.com')) {
          cloudinaryUploadedCount++;
        }
        const entity = this.productRepo.create({
          id: item.id,
          categoryId: item.categoryId,
          name: item.name,
          description: item.description,
          basePrice: item.basePrice,
          imageUrl: resolvedImageUrl,
          sizes: item.sizes,
          availableToppings: item.availableToppings,
          isActive: true,
        });
        await this.productRepo.save(entity);
      }
      this.logger.log(
        `Seeded ${SEED_PRODUCTS.length} products (${cloudinaryUploadedCount} uploaded to Cloudinary).`,
      );
    } else if (this.cloudinaryService.isConfigured()) {
      // If products already exist but some still use local/external non-Cloudinary URLs, migrate them to Cloudinary
      const seedMap = new Map<string, SeedProductItem>(SEED_PRODUCTS.map((s) => [s.id, s]));
      for (const product of existingProducts) {
        if (!product.imageUrl || !product.imageUrl.includes('res.cloudinary.com')) {
          const seedRef = seedMap.get(product.id) || {
            id: product.id,
            categoryId: product.categoryId,
            name: product.name,
            description: product.description || '',
            basePrice: product.basePrice,
            imageUrl: product.imageUrl || '/products/tra-sua-tran-chau.jpg',
            sizes: product.sizes || [],
            availableToppings: product.availableToppings || [],
          };
          const newUrl = await this.resolveSeedImageToCloudinary(seedRef);
          if (newUrl && newUrl !== product.imageUrl) {
            product.imageUrl = newUrl;
            await this.productRepo.save(product);
            if (newUrl.includes('res.cloudinary.com')) {
              cloudinaryUploadedCount++;
            }
          }
        }
      }
      if (cloudinaryUploadedCount > 0) {
        this.logger.log(
          `Migrated ${cloudinaryUploadedCount} existing product images to Cloudinary (pos_n70/products).`,
        );
      }
    }

    return {
      categoriesCount: await this.categoryRepo.count(),
      toppingsCount: await this.toppingRepo.count(),
      productsCount: await this.productRepo.count(),
      cloudinaryUploadedCount,
    };
  }

  async getCategories(includeInactive = false): Promise<Category[]> {
    return this.categoryRepo.find({
      where: includeInactive ? {} : { isActive: true },
      order: { displayOrder: 'ASC', id: 'ASC' },
    });
  }

  async createCategory(dto: { id?: string; name: string; description?: string; displayOrder?: number }): Promise<Category> {
    if (!dto?.name?.trim()) {
      throw new BadRequestException('Tên danh mục không được để trống');
    }

    let id = dto.id?.trim();
    if (!id) {
      const all = await this.categoryRepo.find();
      let maxNum = 0;
      for (const c of all) {
        const m = /^C(\d+)$/i.exec(c.id);
        if (m) {
          const num = parseInt(m[1], 10);
          if (num > maxNum) maxNum = num;
        }
      }
      id = `C${maxNum + 1}`;
    }

    const category = this.categoryRepo.create({
      id,
      name: dto.name.trim(),
      description: dto.description || '',
      displayOrder: dto.displayOrder ?? 0,
      isActive: true,
    });
    return this.categoryRepo.save(category);
  }

  async updateCategory(
    id: string,
    dto: { name?: string; description?: string; displayOrder?: number; isActive?: boolean },
  ): Promise<Category> {
    const category = await this.categoryRepo.findOne({ where: { id } });
    if (!category) {
      throw new NotFoundException(`Không tìm thấy danh mục ${id}`);
    }
    if (dto.name !== undefined) {
      const trimmed = String(dto.name).trim();
      if (!trimmed) {
        throw new BadRequestException('Tên danh mục không được để trống');
      }
      category.name = trimmed;
    }
    if (dto.description !== undefined) {
      category.description = String(dto.description ?? '');
    }
    if (dto.displayOrder !== undefined && Number.isFinite(Number(dto.displayOrder))) {
      category.displayOrder = Number(dto.displayOrder);
    }
    if (dto.isActive !== undefined) {
      category.isActive = Boolean(dto.isActive);
    }
    return this.categoryRepo.save(category);
  }

  async deleteCategory(id: string): Promise<{ deleted: boolean; id: string }> {
    const category = await this.categoryRepo.findOne({ where: { id } });
    if (!category) {
      throw new NotFoundException(`Không tìm thấy danh mục ${id}`);
    }
    const productCount = await this.productRepo.count({
      where: { categoryId: id, isActive: true },
    });
    if (productCount > 0) {
      throw new BadRequestException(
        `Không thể xóa danh mục "${category.name}" vì vẫn còn ${productCount} món đang hoạt động. Vui lòng chuyển hoặc xóa các món trước.`,
      );
    }
    await this.categoryRepo.remove(category);
    return { deleted: true, id };
  }

  async getToppings(includeInactive = false): Promise<Topping[]> {
    return this.toppingRepo.find({
      where: includeInactive ? {} : { isActive: true },
      order: { id: 'ASC' },
    });
  }

  async createTopping(dto: { id?: string; name: string; price?: number | string }): Promise<Topping> {
    if (!dto?.name?.trim()) {
      throw new BadRequestException('Tên topping không được để trống');
    }

    const parsedPrice = Number(dto.price ?? 0);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      throw new BadRequestException('Giá topping phải là số không âm');
    }

    let id = dto.id?.trim();
    if (!id) {
      const all = await this.toppingRepo.find();
      let maxNum = 0;
      for (const t of all) {
        const m = /^T(\d+)$/i.exec(t.id);
        if (m) {
          const num = parseInt(m[1], 10);
          if (num > maxNum) maxNum = num;
        }
      }
      id = `T${maxNum + 1}`;
    }

    const topping = this.toppingRepo.create({
      id,
      name: dto.name.trim(),
      price: Math.round(parsedPrice),
      isActive: true,
    });
    return this.toppingRepo.save(topping);
  }

  private async syncToppingMetadataInProducts(
    toppingId: string,
    action: { type: 'update'; name: string; price: number } | { type: 'remove' },
  ): Promise<void> {
    const products = await this.productRepo.find();
    for (const p of products) {
      if (!Array.isArray(p.availableToppings) || p.availableToppings.length === 0) continue;
      const hasMatch = p.availableToppings.some((t) => String(t.id) === String(toppingId));
      if (!hasMatch) continue;

      if (action.type === 'remove') {
        p.availableToppings = p.availableToppings.filter(
          (t) => String(t.id) !== String(toppingId),
        );
      } else {
        p.availableToppings = p.availableToppings.map((t) =>
          String(t.id) === String(toppingId)
            ? { ...t, name: action.name, price: action.price }
            : t,
        );
      }
      await this.productRepo.save(p);
    }
  }

  async updateTopping(
    id: string,
    dto: { name?: string; price?: number | string; isActive?: boolean },
  ): Promise<Topping> {
    const topping = await this.toppingRepo.findOne({ where: { id } });
    if (!topping) {
      throw new NotFoundException(`Không tìm thấy topping ${id}`);
    }
    if (dto.name !== undefined) {
      const trimmed = String(dto.name).trim();
      if (!trimmed) {
        throw new BadRequestException('Tên topping không được để trống');
      }
      topping.name = trimmed;
    }
    if (dto.price !== undefined) {
      const parsedPrice = Number(dto.price);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        throw new BadRequestException('Giá topping phải là số không âm');
      }
      topping.price = Math.round(parsedPrice);
    }
    if (dto.isActive !== undefined) {
      topping.isActive = Boolean(dto.isActive);
    }
    const saved = await this.toppingRepo.save(topping);
    await this.syncToppingMetadataInProducts(saved.id, {
      type: 'update',
      name: saved.name,
      price: Number(saved.price) || 0,
    });
    return saved;
  }

  async deleteTopping(id: string): Promise<{ deleted: boolean; id: string }> {
    const topping = await this.toppingRepo.findOne({ where: { id } });
    if (!topping) {
      throw new NotFoundException(`Không tìm thấy topping ${id}`);
    }
    await this.syncToppingMetadataInProducts(id, { type: 'remove' });
    await this.toppingRepo.remove(topping);
    return { deleted: true, id };
  }

  private sortProductsNaturally(products: Product[]): Product[] {
    return [...products].sort((a, b) => {
      const ma = /^P(\d+)$/i.exec(a.id);
      const mb = /^P(\d+)$/i.exec(b.id);
      if (ma && mb) {
        return parseInt(ma[1], 10) - parseInt(mb[1], 10);
      }
      return a.createdAt && b.createdAt
        ? new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        : a.id.localeCompare(b.id);
    });
  }

  async getProducts(includeInactive = false, branchId?: string): Promise<any[]> {
    const [products, inactiveToppings] = await Promise.all([
      this.productRepo.find(includeInactive ? {} : { where: { isActive: true } }),
      this.toppingRepo.find({ where: { isActive: false }, select: { id: true } }),
    ]);
    const inactiveToppingIds = new Set(inactiveToppings.map((t) => String(t.id)));
    const filterActiveToppings = (list?: ProductToppingItem[]) =>
      Array.isArray(list)
        ? list.filter((t) => !inactiveToppingIds.has(String(t.id)))
        : [];
    const sorted = this.sortProductsNaturally(products);

    const normalizedBranchId = String(branchId ?? '').trim();
    const hasSpecificBranch =
      normalizedBranchId !== '' &&
      normalizedBranchId.toUpperCase() !== 'ALL' &&
      normalizedBranchId.toLowerCase() !== 'null' &&
      normalizedBranchId.toLowerCase() !== 'undefined';

    if (!hasSpecificBranch) {
      return sorted.map((p) => ({
        ...p,
        availableToppings: filterActiveToppings(p.availableToppings),
        isAvailable: true,
        customPrice: null,
        originalBasePrice: Number(p.basePrice) || 0,
      }));
    }

    const overrides = await this.branchAvailabilityRepo.find({
      where: { branchId: normalizedBranchId },
    });
    const overrideMap = new Map<string, BranchProductAvailability>();
    for (const ov of overrides) {
      overrideMap.set(ov.productId, ov);
    }

    return sorted.map((p) => {
      const ov = overrideMap.get(p.id);
      const originalBasePrice = Number(p.basePrice) || 0;
      const customPrice =
        ov && ov.customPrice !== null && ov.customPrice !== undefined
          ? Number(ov.customPrice)
          : null;
      return {
        ...p,
        availableToppings: filterActiveToppings(p.availableToppings),
        originalBasePrice,
        customPrice,
        basePrice: customPrice !== null ? customPrice : originalBasePrice,
        isAvailable: ov ? Boolean(ov.isAvailable) : true,
      };
    });
  }

  async getBranchAvailabilities(branchId: string): Promise<BranchProductAvailability[]> {
    const normalizedBranchId = String(branchId ?? '').trim();
    if (!normalizedBranchId || normalizedBranchId.toUpperCase() === 'ALL') {
      return [];
    }
    return this.branchAvailabilityRepo.find({
      where: { branchId: normalizedBranchId },
    });
  }

  async upsertBranchAvailability(
    productId: string,
    branchId: string,
    dto: { isAvailable?: boolean; customPrice?: number | string | null },
  ): Promise<{
    productId: string;
    branchId: string;
    isAvailable: boolean;
    customPrice: number | null;
    originalBasePrice: number;
    basePrice: number;
  }> {
    const normalizedBranchId = String(branchId ?? '').trim();
    if (
      !normalizedBranchId ||
      normalizedBranchId.toUpperCase() === 'ALL' ||
      normalizedBranchId.toLowerCase() === 'null' ||
      normalizedBranchId.toLowerCase() === 'undefined'
    ) {
      throw new BadRequestException(
        'Vui lòng chọn một chi nhánh cụ thể để cấu hình trạng thái/giá món.',
      );
    }

    const product = await this.getProductById(productId);
    let record = await this.branchAvailabilityRepo.findOne({
      where: { branchId: normalizedBranchId, productId: product.id },
    });

    if (!record) {
      record = this.branchAvailabilityRepo.create({
        branchId: normalizedBranchId,
        productId: product.id,
        isAvailable: true,
        customPrice: null,
      });
    }

    if (dto.isAvailable !== undefined) {
      record.isAvailable =
        typeof dto.isAvailable === 'boolean'
          ? dto.isAvailable
          : String(dto.isAvailable) !== 'false';
    }

    if (dto.customPrice !== undefined) {
      if (dto.customPrice === null || dto.customPrice === '') {
        record.customPrice = null;
      } else {
        const parsed = Number(dto.customPrice);
        if (isNaN(parsed) || parsed < 0) {
          throw new BadRequestException('Giá bán riêng theo chi nhánh phải là số không âm');
        }
        record.customPrice = parsed;
      }
    }

    const saved = await this.branchAvailabilityRepo.save(record);
    const originalBasePrice = Number(product.basePrice) || 0;
    const customPrice =
      saved.customPrice !== null && saved.customPrice !== undefined
        ? Number(saved.customPrice)
        : null;

    return {
      productId: saved.productId,
      branchId: saved.branchId,
      isAvailable: Boolean(saved.isAvailable),
      customPrice,
      originalBasePrice,
      basePrice: customPrice !== null ? customPrice : originalBasePrice,
    };
  }

  async getProductById(id: string): Promise<Product> {
    const product = await this.productRepo.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException(`Không tìm thấy món ăn với mã ${id}`);
    }
    return product;
  }

  async getNextProductCode(): Promise<string> {
    const all = await this.productRepo.find({ select: { id: true } });
    let maxNum = 0;
    for (const p of all) {
      const match = /^P(\d+)$/i.exec(p.id);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      }
    }
    return `P${maxNum + 1}`;
  }

  private parseJsonField<T>(val: any, fallback: T): T {
    if (val === undefined || val === null || val === '') return fallback;
    if (Array.isArray(val) || typeof val === 'object') return val as T;
    if (typeof val === 'string') {
      try {
        return JSON.parse(val) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }

  async uploadProductImage(buffer: Buffer, originalName?: string): Promise<{ imageUrl: string; publicId: string }> {
    const baseName = originalName
      ? path.parse(originalName).name.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase()
      : undefined;
    const publicId = baseName ? `${baseName}_${Date.now()}` : `product_${Date.now()}`;
    const result = await this.cloudinaryService.uploadBuffer(buffer, 'pos_n70/products', publicId);
    return {
      imageUrl: result.secure_url,
      publicId: result.public_id,
    };
  }

  async createProduct(dto: any, fileBuffer?: Buffer, fileName?: string): Promise<Product> {
    if (!dto?.name?.trim()) {
      throw new BadRequestException('Tên món ăn không được để trống');
    }
    if (!dto?.categoryId?.trim()) {
      throw new BadRequestException('Danh mục món ăn (categoryId) không được để trống');
    }

    const id = dto.id?.trim() || (await this.getNextProductCode());
    let imageUrl = (dto.imageUrl || '').trim();

    if (fileBuffer && fileBuffer.length > 0) {
      const uploaded = await this.uploadProductImage(fileBuffer, fileName || id);
      imageUrl = uploaded.imageUrl;
    } else if (!imageUrl) {
      imageUrl = '/products/tra-sua-tran-chau.jpg';
    }

    const defaultSizes: ProductSizeItem[] = [
      { id: 'M', name: 'Size M', priceModifier: 0 },
      { id: 'L', name: 'Size L', priceModifier: 8000 },
    ];

    const sizes = this.parseJsonField<ProductSizeItem[]>(dto.sizes, defaultSizes);
    const availableToppings = this.parseJsonField<ProductToppingItem[]>(dto.availableToppings, []);
    const basePrice = Number(dto.basePrice ?? 0);

    const product = this.productRepo.create({
      id,
      categoryId: dto.categoryId.trim(),
      name: dto.name.trim(),
      description: (dto.description ?? '').trim(),
      basePrice: isNaN(basePrice) ? 0 : basePrice,
      imageUrl,
      sizes: Array.isArray(sizes) && sizes.length > 0 ? sizes : defaultSizes,
      availableToppings: Array.isArray(availableToppings) ? availableToppings : [],
      isActive: dto.isActive !== undefined ? String(dto.isActive) !== 'false' : true,
    });

    return this.productRepo.save(product);
  }

  async updateProduct(id: string, dto: any, fileBuffer?: Buffer, fileName?: string): Promise<Product> {
    const product = await this.getProductById(id);

    if (fileBuffer && fileBuffer.length > 0) {
      const uploaded = await this.uploadProductImage(fileBuffer, fileName || id);
      product.imageUrl = uploaded.imageUrl;
    } else if (dto.imageUrl !== undefined) {
      product.imageUrl = String(dto.imageUrl).trim();
    }

    if (dto.name !== undefined) product.name = String(dto.name).trim();
    if (dto.categoryId !== undefined) product.categoryId = String(dto.categoryId).trim();
    if (dto.description !== undefined) product.description = String(dto.description).trim();
    if (dto.basePrice !== undefined) {
      const parsed = Number(dto.basePrice);
      if (!isNaN(parsed)) product.basePrice = parsed;
    }
    if (dto.sizes !== undefined) {
      product.sizes = this.parseJsonField<ProductSizeItem[]>(dto.sizes, product.sizes);
    }
    if (dto.availableToppings !== undefined) {
      product.availableToppings = this.parseJsonField<ProductToppingItem[]>(
        dto.availableToppings,
        product.availableToppings,
      );
    }
    if (dto.isActive !== undefined) {
      product.isActive = String(dto.isActive) !== 'false';
    }

    return this.productRepo.save(product);
  }

  async deleteProduct(id: string): Promise<{ success: boolean; id: string }> {
    const product = await this.getProductById(id);
    await this.productRepo.remove(product);
    return { success: true, id };
  }
}
