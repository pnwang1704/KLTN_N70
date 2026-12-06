import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Unique,
} from 'typeorm';
import { nullableNumericTransformer } from '../../common/transformers/numeric.transformer';

@Entity('branch_product_availabilities')
@Unique(['branchId', 'productId'])
export class BranchProductAvailability {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 64 })
  branchId: string;

  @Column({ type: 'varchar', length: 64 })
  productId: string;

  @Column({ default: true })
  isAvailable: boolean;

  @Column('decimal', {
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: nullableNumericTransformer,
  })
  customPrice: number | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
