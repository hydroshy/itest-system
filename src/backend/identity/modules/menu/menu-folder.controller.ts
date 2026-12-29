import {
  Body, Controller, Delete, Get, Param, Post, Put, Req, UseGuards, ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { MenuService } from './menu.service';

@ApiTags('Menu & Launcher Folders')
@Controller(['api/v1/menu/folders', 'api/menu/folders', 'menu/folders'])
@UseGuards(JwtAuthGuard)
export class MenuFolderController {
  constructor(private readonly menuService: MenuService) {}

  private assertAdmin(req: any) {
    const roles = (Array.isArray(req?.user?.roles) ? req.user.roles : [req?.user?.userType])
      .map((r: any) => String(typeof r === 'string' ? r : r?.code || r?.name || '').toUpperCase());
    if (!roles.some((r: string) => ['SUPER_ADMIN', 'ADMIN', 'ADMINISTRATOR', 'SUB_ADMIN'].includes(r))) {
      throw new ForbiddenException('Chỉ admin được quản lý launcher folders');
    }
  }

  @Get()
  @ApiOperation({ summary: 'Get launcher folders visible to current user' })
  async getFolders(@Req() req: any) {
    const roles = (Array.isArray(req?.user?.roles) ? req.user.roles : [req?.user?.userType])
      .map((r: any) => String(typeof r === 'string' ? r : r?.code || r?.name || ''));
    const data = await this.menuService.getMenuFolders(roles);
    return { success: true, data, items: data };
  }

  @Post()
  @ApiOperation({ summary: 'Create a launcher folder (admin)' })
  async createFolder(@Body() body: any, @Req() req: any) {
    this.assertAdmin(req);
    const id = await this.menuService.createMenuFolder(body);
    return { success: true, data: { id } };
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a launcher folder (admin)' })
  async updateFolder(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    this.assertAdmin(req);
    await this.menuService.updateMenuFolder(id, body);
    return { success: true, data: { id } };
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a launcher folder (admin)' })
  async deleteFolder(@Param('id') id: string, @Req() req: any) {
    this.assertAdmin(req);
    await this.menuService.deleteMenuFolder(id);
    return { success: true };
  }

  @Put(':id/cards')
  @ApiOperation({ summary: 'Assign card IDs to a launcher folder (admin)' })
  async setFolderCards(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    this.assertAdmin(req);
    await this.menuService.setMenuFolderCards(id, body?.cardIds || []);
    return { success: true, data: { id, cardIds: body?.cardIds || [] } };
  }
}
