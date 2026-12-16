import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  OneToMany,
} from 'typeorm';
import { StocktakeItem } from './stocktake-item.entity';

export enum StocktakeStatus {
  DRAFT = 'DRAFT',
  PENDING_APPROVAL = 'PENDING_APPROVAL',
  APPROVED = 'APPROVED',
  CANCELLED = 'CANCELLED',
}

export enum StocktakeMode {
  END_OF_SHIFT = 'END_OF_SHIFT',
  LIVE_COUNT = 'LIVE_COUNT',
}

@Entity('stocktake_sessions')
export class StocktakeSession {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', unique: true })
  code: string;

  @Column({ type: 'varchar' })
  branchId: string;

  @Column({ type: 'varchar', default: StocktakeStatus.DRAFT })
  status: StocktakeStatus;

  @Column({ type: 'varchar', default: StocktakeMode.END_OF_SHIFT })
  mode: StocktakeMode;

  @CreateDateColumn({ type: 'timestamptz' })
  startedAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  approvedAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  createdBy: string | null;

  @Column({ type: 'varchar', nullable: true })
  approvedBy: string | null;

  @Column('decimal', { precision: 14, scale: 2, default: 0 })
  totalVarianceValue: number;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @OneToMany(() => StocktakeItem, (item) => item.session, { cascade: true })
  items: StocktakeItem[];
}
