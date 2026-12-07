import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import { ProductService } from './product.service';

@Controller()
export class ProductController {
  constructor(private readonly productService: ProductService) {}

  // ========================================================
  // HTTP REST ENDPOINTS (Port 3002)
  // ========================================================

  @Get('categories')
  async getCategoriesHttp(@Query('includeInactive') includeInactive?: string) {
    return this.productService.getCategories(includeInactive === 'true');
  }

  @Post('categories')
  async createCategoryHttp(@Body() body: any) {
    return this.productService.createCategory(body);
  }

  @Patch('categories/:id')
  async updateCategoryHttp(@Param('id') id: string, @Body() body: any) {
    return this.productService.updateCategory(id, body);
  }

  @Delete('categories/:id')
  async deleteCategoryHttp(@Param('id') id: string) {
    return this.productService.deleteCategory(id);
  }

  @Get('toppings')
  async getToppingsHttp(@Query('includeInactive') includeInactive?: string) {
    return this.productService.getToppings(includeInactive === 'true');
  }

  @Post('toppings')
  async createToppingHttp(@Body() body: any) {
    return this.productService.createTopping(body);
  }

  @Patch('toppings/:id')
  async updateToppingHttp(@Param('id') id: string, @Body() body: any) {
    return this.productService.updateTopping(id, body);
  }

  @Delete('toppings/:id')
  async deleteToppingHttp(@Param('id') id: string) {
    return this.productService.deleteTopping(id);
  }

  @Get('products')
  async getProductsHttp(
    @Query('includeInactive') includeInactive?: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.productService.getProducts(includeInactive === 'true', branchId);
  }

  @Get('products/branch-availability/:branchId')
  async getBranchAvailabilitiesHttp(@Param('branchId') branchId: string) {
    return this.productService.getBranchAvailabilities(branchId);
  }

  @Patch('products/:id/availability')
  async updateBranchAvailabilityHttp(
    @Param('id') id: string,
    @Body() body: { branchId: string; isAvailable?: boolean; customPrice?: number | string | null },
  ) {
    return this.productService.upsertBranchAvailability(id, body?.branchId, body);
  }

  @Get('products/:id')
  async getProductByIdHttp(@Param('id') id: string) {
    return this.productService.getProductById(id);
  }

  @Post('products/upload')
  @UseInterceptors(FileInterceptor('file'))
  async uploadProductImageHttp(@UploadedFile() file: Express.Multer.File) {
    if (!file || !file.buffer) {
      throw new BadRequestException('Vui lòng đính kèm file ảnh trong trường "file" (multipart/form-data)');
    }
    return this.productService.uploadProductImage(file.buffer, file.originalname);
  }

  @Post('products/seed')
  async seedProductsHttp() {
    return this.productService.seedInitialData();
  }

  @Post('products')
  @UseInterceptors(FileInterceptor('file'))
  async createProductHttp(
    @Body() body: any,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.productService.createProduct(body, file?.buffer, file?.originalname);
  }

  @Patch('products/:id')
  @UseInterceptors(FileInterceptor('file'))
  async patchProductHttp(
    @Param('id') id: string,
    @Body() body: any,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.productService.updateProduct(id, body, file?.buffer, file?.originalname);
  }

  @Put('products/:id')
  @UseInterceptors(FileInterceptor('file'))
  async putProductHttp(
    @Param('id') id: string,
    @Body() body: any,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.productService.updateProduct(id, body, file?.buffer, file?.originalname);
  }

  @Delete('products/:id')
  async deleteProductHttp(@Param('id') id: string) {
    return this.productService.deleteProduct(id);
  }

  // ========================================================
  // RABBITMQ RPC MESSAGE PATTERNS ('product_queue')
  // ========================================================

  @MessagePattern({ cmd: 'get_categories' })
  async getCategoriesRpc(@Payload() data?: { includeInactive?: boolean }) {
    return this.productService.getCategories(Boolean(data?.includeInactive));
  }

  @MessagePattern({ cmd: 'create_category' })
  async createCategoryRpc(@Payload() data: any) {
    try {
      return await this.productService.createCategory(data);
    } catch (err: any) {
      throw new RpcException(err?.response || { statusCode: 400, message: err?.message });
    }
  }

  @MessagePattern({ cmd: 'update_category' })
  async updateCategoryRpc(@Payload() data: { id: string; body: any }) {
    try {
      return await this.productService.updateCategory(data.id, data.body || {});
    } catch (err: any) {
      throw new RpcException(err?.response || { statusCode: 400, message: err?.message });
    }
  }

  @MessagePattern({ cmd: 'delete_category' })
  async deleteCategoryRpc(@Payload() data: { id: string }) {
    try {
      return await this.productService.deleteCategory(data.id);
    } catch (err: any) {
      throw new RpcException(err?.response || { statusCode: 400, message: err?.message });
    }
  }

  @MessagePattern({ cmd: 'get_toppings' })
  async getToppingsRpc(@Payload() data?: { includeInactive?: boolean }) {
    return this.productService.getToppings(Boolean(data?.includeInactive));
  }

  @MessagePattern({ cmd: 'create_topping' })
  async createToppingRpc(@Payload() data: any) {
    try {
      return await this.productService.createTopping(data);
    } catch (err: any) {
      throw new RpcException(err?.response || { statusCode: 400, message: err?.message });
    }
  }

  @MessagePattern({ cmd: 'update_topping' })
  async updateToppingRpc(@Payload() data: { id: string; body: any }) {
    try {
      return await this.productService.updateTopping(data.id, data.body || {});
    } catch (err: any) {
      throw new RpcException(err?.response || { statusCode: 400, message: err?.message });
    }
  }

  @MessagePattern({ cmd: 'delete_topping' })
  async deleteToppingRpc(@Payload() data: { id: string }) {
    try {
      return await this.productService.deleteTopping(data.id);
    } catch (err: any) {
      throw new RpcException(err?.response || { statusCode: 400, message: err?.message });
    }
  }

  @MessagePattern({ cmd: 'get_products' })
  async getProductsRpc(@Payload() data?: { includeInactive?: boolean; branchId?: string }) {
    return this.productService.getProducts(Boolean(data?.includeInactive), data?.branchId);
  }

  @MessagePattern({ cmd: 'get_branch_product_availabilities' })
  async getBranchAvailabilitiesRpc(@Payload() data: { branchId: string }) {
    return this.productService.getBranchAvailabilities(data?.branchId);
  }

  @MessagePattern({ cmd: 'update_branch_product_availability' })
  async updateBranchAvailabilityRpc(
    @Payload()
    data: {
      id: string;
      branchId: string;
      isAvailable?: boolean;
      customPrice?: number | string | null;
    },
  ) {
    try {
      return await this.productService.upsertBranchAvailability(data.id, data.branchId, {
        isAvailable: data.isAvailable,
        customPrice: data.customPrice,
      });
    } catch (err: any) {
      throw new RpcException(err?.response || { statusCode: 400, message: err?.message });
    }
  }

  @MessagePattern({ cmd: 'get_product' })
  async getProductByIdRpc(@Payload() data: { id: string }) {
    try {
      return await this.productService.getProductById(data.id);
    } catch (err: any) {
      throw new RpcException(err?.response || { statusCode: 404, message: err?.message });
    }
  }

  @MessagePattern({ cmd: 'upload_product_image' })
  async uploadProductImageRpc(@Payload() data: { fileBase64: string; originalName?: string }) {
    try {
      const buffer = Buffer.from(data.fileBase64, 'base64');
      return await this.productService.uploadProductImage(buffer, data.originalName);
    } catch (err: any) {
      throw new RpcException(err?.response || { statusCode: 400, message: err?.message });
    }
  }

  @MessagePattern({ cmd: 'create_product' })
  async createProductRpc(@Payload() data: { dto: any; fileBase64?: string; originalName?: string }) {
    try {
      const buffer = data.fileBase64 ? Buffer.from(data.fileBase64, 'base64') : undefined;
      return await this.productService.createProduct(data.dto || data, buffer, data.originalName);
    } catch (err: any) {
      throw new RpcException(err?.response || { statusCode: 400, message: err?.message });
    }
  }

  @MessagePattern({ cmd: 'update_product' })
  async updateProductRpc(
    @Payload() data: { id: string; dto: any; fileBase64?: string; originalName?: string },
  ) {
    try {
      const buffer = data.fileBase64 ? Buffer.from(data.fileBase64, 'base64') : undefined;
      return await this.productService.updateProduct(data.id, data.dto, buffer, data.originalName);
    } catch (err: any) {
      throw new RpcException(err?.response || { statusCode: 400, message: err?.message });
    }
  }

  @MessagePattern({ cmd: 'delete_product' })
  async deleteProductRpc(@Payload() data: { id: string }) {
    try {
      return await this.productService.deleteProduct(data.id);
    } catch (err: any) {
      throw new RpcException(err?.response || { statusCode: 404, message: err?.message });
    }
  }

  @MessagePattern({ cmd: 'seed_products' })
  async seedProductsRpc() {
    return this.productService.seedInitialData();
  }
}

