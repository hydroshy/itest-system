import { Module } from '@nestjs/common';
import { DynamicDatabaseModule } from '../database/dynamic-database.module';
import { RealtimeModule } from '../realtime/modules/realtime/realtime.module';
import { PluginStorageService } from './plugin-storage.service';
import { PluginManagerService } from './plugin-manager.service';
import { PluginManagerController } from './plugin-manager.controller';
import { GlobalMemmapImportService } from './global-memmap-import.service';
import { MemmapGlobalImportController } from './memmap-global-import.controller';
import { LorawanChirpstackAdapterController } from './lorawan-chirpstack.adapter.controller';
import { MemmapManagerAdapterController } from './memmap-manager.adapter.controller';
import { FinalConfigAdapterController } from './final-config.adapter.controller';
import { PreconfigAdapterController } from './preconfig.adapter.controller';
import { TraceabilityAdapterController } from './traceability.adapter.controller';
import { DisManagerAdapterController } from './dis-manager.adapter.controller';
import { TestingAdapterController } from './testing.adapter.controller';
import { DeviceAdapterController } from './device.adapter.controller';
import { DecoderAdapterController } from './decoder.adapter.controller';
import { SoTestBatchAdapterController } from './so-test-batch.adapter.controller';
import { RdTestingAdapterController } from './rd-testing.adapter.controller';
import { DevicePayloadAdapterController } from './device-payload.adapter.controller';
import { DisClientService } from './dis-client/dis-client.service';

@Module({
  imports: [DynamicDatabaseModule, RealtimeModule],
  providers: [PluginStorageService, PluginManagerService, DisClientService, GlobalMemmapImportService],
  controllers: [
    PluginManagerController,
    MemmapGlobalImportController,
    LorawanChirpstackAdapterController,
    MemmapManagerAdapterController,
    FinalConfigAdapterController,
    PreconfigAdapterController,
    TraceabilityAdapterController,
    DisManagerAdapterController,
    TestingAdapterController,
    DeviceAdapterController,
    DecoderAdapterController,
    SoTestBatchAdapterController,
    RdTestingAdapterController,
    DevicePayloadAdapterController,
  ],
  exports: [PluginStorageService, PluginManagerService, DisClientService],
})
export class PluginManagementModule {}

