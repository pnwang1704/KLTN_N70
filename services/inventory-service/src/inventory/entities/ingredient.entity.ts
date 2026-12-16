import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity()
export class Ingredient {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ nullable: true, default: '1' })
  branchId: string;

  @Column()
  name: string;

  @Column()
  unit: string;

  @Column('decimal', { precision: 10, scale: 2, default: 0 })
  currentStock: number;

  @Column('decimal', { precision: 10, scale: 2, default: 0 })
  minStock: number;

  @Column('decimal', { precision: 10, scale: 2, default: 0 })
  minStockThreshold: number;

  @Column('decimal', { precision: 10, scale: 2, default: 0 })
  costPerUnit: number;

  // Quy đổi đơn vị mua hàng (UoM) — VD: "Thùng 12L" với conversionFactor = 12000 (ml)
  @Column({ type: 'varchar', nullable: true })
  purchaseUnit: string | null;

  @Column('decimal', { precision: 12, scale: 4, default: 1 })
  conversionFactor: number;

  // Override ngưỡng hao hụt cho phép riêng từng nguyên liệu (%), NULL -> dùng mặc định inventory_settings
  @Column('decimal', { precision: 5, scale: 2, nullable: true })
  allowedVariancePercent: number | null;

  // Nhà cung cấp mặc định (dùng ở Đợt 2 để gom PO tự động từ AI Forecast)
  @Column({ type: 'uuid', nullable: true })
  defaultSupplierId: string | null;
}
