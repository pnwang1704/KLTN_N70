import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { columnNumericTransformer } from '../../common/transformers/numeric.transformer';

@Entity('employees')
export class Employee {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar' })
  branchId: string;

  @Column({ unique: true })
  employeeCode: string;

  @Column()
  fullName: string;

  @Column({ default: 'WAITER' })
  role: string; // 'CASHIER' | 'BARISTA' | 'WAITER' | 'MANAGER'

  @Column({ default: '1234' })
  pinCode: string;

  @Column({ type: 'int', default: 0 })
  pinFailedAttempts: number;

  @Column({ type: 'timestamptz', nullable: true })
  pinLockedUntil?: Date | null;

  @Column({ type: 'varchar', default: 'HOURLY' })
  salaryType: string; // 'HOURLY' | 'MONTHLY'

  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 28000,
    transformer: columnNumericTransformer,
  })
  hourlyRate: number;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 7500000,
    transformer: columnNumericTransformer,
  })
  monthlySalary: number;

  @Column('decimal', {
    precision: 12,
    scale: 2,
    default: 300000,
    transformer: columnNumericTransformer,
  })
  defaultAllowance: number;

  @Column({ type: 'varchar', nullable: true })
  bankName?: string | null;

  @Column({ type: 'varchar', nullable: true })
  bankAccount?: string | null;

  @Column({ type: 'text', nullable: true })
  avatarUrl?: string | null;

  @Column({ type: 'jsonb', nullable: true })
  faceDescriptor?: number[] | null;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
