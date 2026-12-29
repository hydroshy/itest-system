import { Module } from '@nestjs/common';
import { DynamicDatabaseModule } from '../../../database/dynamic-database.module';
import { MenuController } from './menu.controller';
import { MenuFolderController } from './menu-folder.controller';
import { MenuService } from './menu.service';

@Module({
  imports: [DynamicDatabaseModule],
  controllers: [MenuController, MenuFolderController],
  providers: [MenuService],
  exports: [MenuService],
})
export class MenuModule {}
