import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { DynamicDatabaseService } from '../database/dynamic-database.service';
import { MemmapProfileEntity } from '../core-models/memmap-profile.entity';
import { MemmapRegisterEntity } from '../core-models/memmap-register.entity';
import { GlobalMemmapImportService, GlobalImportOptions } from './global-memmap-import.service';

@Controller()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class MemmapGlobalImportController {
  constructor(
    private readonly databaseService: DynamicDatabaseService,
    private readonly globalImportService: GlobalMemmapImportService,
  ) {}

  private options(body?: any): GlobalImportOptions {
    return {
      expectedCandidateProfiles: body?.expectedCandidateProfiles,
      requireDevDatabase: body?.requireDevDatabase,
      databaseName: body?.databaseName,
    };
  }

  @Get([
    'api/plugins/memmap-manager/global/eligible',
    'api/v1/plugins/memmap-manager/global/eligible',
  ])
  @RequirePermissions('memmap:profiles:manage')
  async getEligible(@Req() req: any) {
    const source = this.databaseService.getDataSourceForTable('memmap_profiles');
    return this.globalImportService.getEligible(source, req?.user, this.options(undefined));
  }

  @Post([
    'api/plugins/memmap-manager/global/import/preview',
    'api/v1/plugins/memmap-manager/global/import/preview',
  ])
  @RequirePermissions('memmap:profiles:manage')
  async preview(@Body() body?: any, @Req() req?: any) {
    const source = this.databaseService.getDataSourceForTable('memmap_profiles');
    return this.globalImportService.run(source, 'dry-run', req?.user, this.options(body));
  }

  @Post([
    'api/plugins/memmap-manager/global/import',
    'api/v1/plugins/memmap-manager/global/import',
  ])
  @RequirePermissions('memmap:profiles:manage')
  async import(@Body() body?: any, @Req() req?: any) {
    const source = this.databaseService.getDataSourceForTable('memmap_profiles');
    const result = await this.globalImportService.run(source, 'commit', req?.user, this.options(body));
    if (result.blocked) {
      throw new ForbiddenException({
        success: false,
        message: result.message,
        snapshot: result.snapshot,
        counts: result.counts,
      });
    }
    if (!result.transactionCommitted && result.counts.error > 0) {
      throw new BadRequestException({
        success: false,
        message: result.message,
        snapshot: result.snapshot,
        counts: result.counts,
      });
    }
    return result;
  }
}
