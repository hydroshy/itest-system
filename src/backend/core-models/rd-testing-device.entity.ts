import { Entity, Column, PrimaryColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'rd_testing_devices', schema: 'system_schema' })
export class RdTestingDeviceEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id: string;

  @Column({ name: 'deviceName', type: 'varchar', length: 255 })
  deviceName: string;

  @Column({ name: 'connectivity', type: 'varchar', length: 64, default: 'LoRaWAN' })
  connectivity: string;

  @Column({ name: 'fwVersion', type: 'varchar', length: 128, nullable: true })
  fwVersion: string | null;

  @Column({ name: 'fwCode', type: 'varchar', length: 128, nullable: true })
  fwCode: string | null;

  @Column({ name: 'hwVersion', type: 'varchar', length: 128, nullable: true })
  hwVersion: string | null;

  @Column({ name: 'meVersion', type: 'varchar', length: 128, nullable: true })
  meVersion: string | null;

  @Column({ name: 'devEui', type: 'varchar', length: 64, nullable: true })
  devEui: string | null;

  @Column({ name: 'appEui', type: 'varchar', length: 64, nullable: true })
  appEui: string | null;

  @Column({ name: 'appKey', type: 'varchar', length: 128, nullable: true })
  appKey: string | null;

  @Column({ name: 'itemCode', type: 'varchar', length: 128, nullable: true })
  itemCode: string | null;

  @Column({ name: 'serialNumber', type: 'varchar', length: 128, nullable: true })
  serialNumber: string | null;

  @Column({ name: 'regionCode', type: 'varchar', length: 64, default: 'AS923-1', nullable: true })
  regionCode: string | null;

  @Column({ name: 'deviceClass', type: 'varchar', length: 32, default: 'CLASS_A', nullable: true })
  deviceClass: string | null;

  @Column({ name: 'sensorType', type: 'varchar', length: 64, default: '1', nullable: true })
  sensorType: string | null;

  @Column({ name: 'registeredBy', type: 'varchar', length: 128, default: 'tester' })
  registeredBy: string;

  @Column({ name: 'registeredAt', type: 'timestamptz', default: () => 'CURRENT_TIMESTAMP' })
  registeredAt: Date;

  @Column({ name: 'serverId', type: 'varchar', length: 64, nullable: true })
  serverId: string | null;

  @Column({ name: 'tenantId', type: 'varchar', length: 128, nullable: true })
  tenantId: string | null;

  @Column({ name: 'applicationId', type: 'varchar', length: 128, nullable: true })
  applicationId: string | null;

  @Column({ name: 'deviceProfileId', type: 'varchar', length: 128, nullable: true })
  deviceProfileId: string | null;

  @Column({ name: 'status', type: 'varchar', length: 64, default: 'ACTIVE' })
  status: string;

  @Column({ name: 'metadata', type: 'jsonb', default: () => "'{}'::jsonb" })
  metadata: Record<string, any>;

  @CreateDateColumn({ name: 'createdAt', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updatedAt', type: 'timestamptz' })
  updatedAt: Date;
}
