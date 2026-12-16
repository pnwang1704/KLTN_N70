import { Entity, PrimaryGeneratedColumn, Column, UpdateDateColumn, Unique } from 'typeorm';

@Entity('inventory_settings')
@Unique(['branchId'])
export class InventorySetting {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // NULL = cấu hình mặc định toàn chuỗi; giá trị cụ thể = cấu hình riêng cho chi nhánh đó
  @Column({ type: 'varchar', nullable: true })
  branchId: string | null;

  @Column('decimal', { precision: 5, scale: 2, default: 3.0 })
  defaultAllowedVariancePercent: number;

  @Column({ type: 'int', default: 5 })
  expiryWarningDays: number;

  @Column({ type: 'boolean', default: true })
  requireApprovalForStocktake: boolean;

  @Column({ type: 'boolean', default: false })
  requireApprovalForWastage: boolean;

  @Column({ type: 'varchar', nullable: true })
  updatedBy: string | null;

  @UpdateDateColumn()
  updatedAt: Date;
}
