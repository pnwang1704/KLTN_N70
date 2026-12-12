import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

export type PointTransactionType = 'EARN' | 'REDEEM' | 'ADJUST' | 'EXPIRE';

@Entity('point_transactions')
export class PointTransaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 64 })
  customerId: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  orderId: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  voucherCode: string | null;

  @Column({ type: 'varchar', length: 20 })
  type: PointTransactionType;

  @Column({ type: 'int' })
  points: number;

  @Column({ type: 'int', default: 0 })
  remainingPoints: number;

  @Column({ type: 'int', default: 0 })
  balanceAfter: number;

  @Column({ type: 'timestamp', nullable: true })
  expiresAt: Date | null;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
