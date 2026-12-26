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
import { GlobalMemmapImportService, GlobalImportOptions } from './global-memmap-import.service';

@Controller()
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class MemmapGlobalImportController {
  constructor(private readonly globalImportService: GlobalMemmapImportService) {}

  /** Client may only supply snapshot expectation and explicit skip-confirmation. */
  private options(body?: any): GlobalImportOptions {
    return {
      expectedCandidateProfiles: body?.expectedCandidateProfiles,
      skipConflicts: body?.skipConflicts === true,
      confirmSkipConflicts: body?.confirmSkipConflicts === true,
    };
  }

  @Get([
    'api/plugins/memmap-manager/global/eligible',
    'api/v1/plugins/memmap-manager/global/eligible',
  ])
  @RequirePermissions('memmap:profiles:manage')
  async getEligible(@Req() req: any) {
    return this.globalImportService.getEligible(req?.user, this.options(undefined));
  }

  @Get([
    'api/plugins/memmap-manager/global/config',
    'api/v1/plugins/memmap-manager/global/config',
  ])
  @RequirePermissions('memmap:profiles:manage')
  getConfig() {
    return this.globalImportService.getCommitCapability();
  }

  @Post([
    'api/plugins/memmap-manager/global/import/preview',
    'api/v1/plugins/memmap-manager/global/import/preview',
  ])
  @RequirePermissions('memmap:profiles:manage')
  async preview(@Body() body?: any, @Req() req?: any) {
    return this.globalImportService.run('dry-run', req?.user, this.options(body));
  }

  @Post([
    'api/plugins/memmap-manager/global/import',
    'api/v1/plugins/memmap-manager/global/import',
  ])
  @RequirePermissions('memmap:profiles:manage')
  async import(@Body() body?: any, @Req() req?: any) {
    const result = await this.globalImportService.run('commit', req?.user, this.options(body));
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
