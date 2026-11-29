import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, OneToMany, OneToOne } from 'typeorm';
import { OrderItem } from './order-item.entity';
import { Payment } from './payment.entity';
import { columnNumericTransformer } from '../../common/transformers/numeric.transformer';

export enum OrderType {
  AT_TABLE = 'AT_TABLE',
  TAKE_AWAY = 'TAKE_AWAY',
}

export enum OrderStatus {
  WAITING_CONFIRM = 'WAITING_CONFIRM',
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  PREPARING = 'PREPARING',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  PAID = 'PAID',
  CANCELLED = 'CANCELLED',
  VOIDED = 'VOIDED',
}

@Entity()
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  branchId: string;

  @Column({ nullable: true })
  tableId: string;

  @Column({ nullable: true })
  cashierId: string;

  @Column({ type: 'varchar', nullable: true })
  createdBy: string;

  @Column({ type: 'bigint', nullable: true })
  orderCode: number;

  @Column({
    type: 'enum',
    enum: OrderType,
    default: OrderType.AT_TABLE,
  })
  orderType: OrderType;

  @Column({
    type: 'enum',
    enum: OrderStatus,
    default: OrderStatus.PENDING,
  })
  status: OrderStatus;

  @Column('decimal', { precision: 10, scale: 2, transformer: columnNumericTransformer })
  totalAmount: number;

  @Column('decimal', { precision: 10, scale: 2, transformer: columnNumericTransformer })
  finalAmount: number;

  @Column({ type: 'int', default: 0, nullable: true })
  discountPercent: number;

  @Column({ type: 'varchar', length: 50, nullable: true })
  voucherCode: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  customerId: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  customerPhone: string;

  @Column({ type: 'int', default: 0, nullable: true })
  pointsEarned: number;

  @Column({ type: 'varchar', nullable: true })
  paymentMethod: string;

  @Column({ type: 'text', nullable: true })
  cancelReason: string;

  @Column({ type: 'varchar', nullable: true })
  cancelledBy: string;

  @Column({ type: 'timestamp', nullable: true })
  cancelledAt: Date;

  @OneToMany(() => OrderItem, item => item.order, { cascade: true })
  items: OrderItem[];

  @OneToOne(() => Payment, payment => payment.order, { cascade: true })
  payment: Payment;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
