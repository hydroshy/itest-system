import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { MemmapRegisterEntity } from './memmap-register.entity';

@Entity({ schema: 'memmap_manager', name: 'memmap_profiles' })
@Index('idx_memmap_profiles_name', ['name'])
@Index('idx_memmap_profiles_created_at', ['createdAt'])
@Index('idx_memmap_profiles_item_code_fw_version', ['itemCode', 'fwVersion'])
@Index('idx_memmap_profiles_item_code', ['itemCode'])
@Index('idx_memmap_profiles_fw_version', ['fwVersion'])
export class MemmapProfileEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description?: string | null;

  @Column({ name: 'source_format', type: 'varchar', length: 20, default: 'json' })
  sourceFormat: string;

  @Column({ name: 'source_type', type: 'varchar', length: 30, default: 'manual' })
  sourceType: string;

  @Column({ name: 'source_id', type: 'varchar', length: 100, nullable: true })
  sourceId?: string | null;

  @Column({ name: 'version_id', type: 'varchar', length: 100, nullable: true })
  versionId?: string | null;

  @Column({ name: 'source_sheet', type: 'varchar', length: 100, nullable: true })
  sourceSheet?: string | null;

  @Column({ name: 'source_fw_version', type: 'varchar', length: 100, nullable: true })
  sourceFwVersion?: string | null;

  @Column({ name: 'source_hw_version', type: 'varchar', length: 100, nullable: true })
  sourceHwVersion?: string | null;

  @Column({ name: 'source_profile_hash', type: 'varchar', length: 128, nullable: true })
  sourceProfileHash?: string | null;

  @Column({ name: 'source_connectivity', type: 'varchar', length: 30, nullable: true })
  sourceConnectivity?: string | null;

  @Column({ name: 'source_metadata', type: 'jsonb', nullable: true })
  sourceMetadata?: Record<string, any> | null;

  @Column({ name: 'item_code_aliases', type: 'jsonb', nullable: true })
  itemCodeAliases?: string[] | null;

  @Column({ name: 'global_profile_key', type: 'varchar', length: 255, nullable: true })
  globalProfileKey?: string | null;

  @Column({ name: 'item_code', type: 'varchar', length: 100, nullable: true })
  itemCode?: string | null;

  @Column({ name: 'fw_version', type: 'varchar', length: 50, nullable: true })
  fwVersion?: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  sku?: string | null;

  @Column({ name: 'long_fw', type: 'varchar', length: 100, nullable: true })
  longFw?: string | null;

  @Column({ name: 'short_fw', type: 'varchar', length: 100, nullable: true })
  shortFw?: string | null;

  @Column({ name: 'dec_check', type: 'boolean', default: true })
  decCheck: boolean;

  @Column({ name: 'hex_check', type: 'boolean', default: true })
  hexCheck: boolean;

  @Column({ name: 'date_create', type: 'timestamptz', nullable: true })
  dateCreate?: Date | null;

  @Column({ name: 'created_by', type: 'varchar', length: 100, nullable: true })
  createdBy?: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @OneToMany(() => MemmapRegisterEntity, (reg) => reg.profile, {
    cascade: true,
  })
  registers: MemmapRegisterEntity[];

  registersCount?: number;
}
