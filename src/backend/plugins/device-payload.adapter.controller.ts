import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Param,
  Logger,
  Optional,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { DynamicDatabaseService } from '../database/dynamic-database.service';
import { RealtimeService } from '../realtime/modules/realtime/realtime.service';
import { DecoderAdapterController } from './decoder.adapter.controller';

export interface IngestDevicePayloadDto {
  devEui: string;
  rawPayload: string;
  fPort?: number;
  fCnt?: number;
  packetType?: string;
  deviceId?: string;
  decodedPayload?: Record<string, any>;
  rfInfo?: Record<string, any>;
  rssi?: number;
  snr?: number;
  frequency?: number;
  autoDecode?: boolean;
}

export interface TroubleshootDevicePayloadDto {
  packetId?: string;
  payload?: string | number[];
  fPort?: number;
  devEui?: string;
  itemCode?: string;
  fwCode?: string;
  fwVersion?: string;
  scriptId?: string;
  script?: string;
  updatePacket?: boolean;
}

@Controller()
export class DevicePayloadAdapterController {
  private readonly logger = new Logger(DevicePayloadAdapterController.name);

  constructor(
    private readonly databaseService: DynamicDatabaseService,
    @Optional() private readonly realtimeService?: RealtimeService,
  ) {}

  @Get(['api/plugins/device-payload/status', 'api/v1/plugins/device-payload/status'])
  async getStatus() {
    return {
      plugin: 'device-payload',
      status: 'online',
      version: '1.0.0',
      description: 'Dedicated Device Telemetry & Live Payload Monitoring Plugin',
      timestamp: new Date().toISOString(),
    };
  }

  @Get(['api/plugins/device-payload/packets', 'api/v1/plugins/device-payload/packets'])
  async getPackets(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('devEui') devEui?: string,
    @Query('fPort') fPort?: string,
    @Query('q') q?: string,
  ) {
    const pageNum = Math.max(1, parseInt(page || '1', 10));
    const pageSize = Math.min(100, Math.max(1, parseInt(limit || '25', 10)));
    const offset = (pageNum - 1) * pageSize;

    try {
      const whereClauses: string[] = [];
      const queryParams: any[] = [];
      let paramIdx = 1;

      if (devEui && devEui.trim()) {
        const cleanEui = devEui.trim().replace(/[^0-9a-fA-F]/g, '').toLowerCase();
        whereClauses.push(`LOWER(REPLACE(dev_eui, ':', '')) = $${paramIdx++}`);
        queryParams.push(cleanEui);
      }

      if (fPort && fPort.trim()) {
        whereClauses.push(`f_port = $${paramIdx++}`);
        queryParams.push(parseInt(fPort.trim(), 10));
      }

      if (q && q.trim()) {
        const kw = `%${q.trim().toLowerCase()}%`;
        whereClauses.push(`(LOWER(dev_eui) LIKE $${paramIdx} OR LOWER(raw_payload) LIKE $${paramIdx} OR CAST(decoded_payload AS TEXT) ILIKE $${paramIdx})`);
        queryParams.push(kw);
        paramIdx++;
      }

      const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
      const ds = this.databaseService.getDataSourceForTable('device_packets') || this.databaseService.getDataSourceForTable('devices');
      if (!ds) throw new Error('Database connection unavailable');

      const countSql = `SELECT COUNT(*) as total FROM system_schema.device_packets ${whereSql}`;
      const countRes = await ds.query(countSql, queryParams);
      const total = parseInt(countRes[0]?.total || '0', 10);

      const dataSql = `
        SELECT id, device_id as "deviceId", dev_eui as "devEui", packet_type as "packetType",
               f_port as "fPort", f_cnt as "fCnt", raw_payload as "rawPayload", 
               decoded_payload as "decodedPayload", rf_info as "rfInfo", rssi, snr, frequency,
               created_at as "createdAt"
        FROM system_schema.device_packets
        ${whereSql}
        ORDER BY created_at DESC
        LIMIT $${paramIdx++} OFFSET $${paramIdx++}
      `;
      const rows = await ds.query(dataSql, [...queryParams, pageSize, offset]);

      return {
        success: true,
        data: rows,
        total,
        page: pageNum,
        limit: pageSize,
        totalPages: Math.ceil(total / pageSize),
      };
    } catch (err: any) {
      this.logger.error(`Error querying device payload packets: ${err.message}`);
      return {
        success: false,
        data: [],
        total: 0,
        page: pageNum,
        limit: pageSize,
        error: err.message,
      };
    }
  }

  @Get(['api/plugins/device-payload/packets/:id', 'api/v1/plugins/device-payload/packets/:id'])
  async getPacketById(@Param('id') id: string) {
    try {
      const ds = this.databaseService.getDataSourceForTable('device_packets') || this.databaseService.getDataSourceForTable('devices');
      if (!ds) throw new Error('Database connection unavailable');

      const sql = `
        SELECT p.id, p.device_id as "deviceId", p.dev_eui as "devEui", p.packet_type as "packetType",
               p.f_port as "fPort", p.f_cnt as "fCnt", p.raw_payload as "rawPayload", 
               p.decoded_payload as "decodedPayload", p.rf_info as "rfInfo", p.rssi, p.snr, p.frequency,
               p.created_at as "createdAt",
               COALESCE(rd."deviceName", dev.device_name) as "deviceName",
               COALESCE(rd."itemCode", dev.item_code) as "itemCode",
               COALESCE(rd."fwCode", dev.fw_code) as "fwCode",
               COALESCE(rd."fwVersion", dev.fw_version) as "fwVersion",
               COALESCE(rd."serialNumber", dev.serial_number) as "serialNumber",
               COALESCE(rd.connectivity, 'LoRaWAN') as "connectivity"
        FROM system_schema.device_packets p
        LEFT JOIN system_schema.rd_testing_devices rd ON LOWER(REPLACE(rd."devEui", ':', '')) = LOWER(REPLACE(p.dev_eui, ':', ''))
        LEFT JOIN devices.devices dev ON LOWER(REPLACE(dev.network_id, ':', '')) = LOWER(REPLACE(p.dev_eui, ':', ''))
        WHERE p.id = $1
      `;
      const rows = await ds.query(sql, [id]);
      if (!rows || rows.length === 0) {
        throw new NotFoundException(`Packet with ID '${id}' not found`);
      }
      return {
        success: true,
        data: rows[0],
      };
    } catch (err: any) {
      if (err instanceof NotFoundException) throw err;
      throw new BadRequestException(err.message);
    }
  }

  @Get(['api/plugins/device-payload/stats', 'api/v1/plugins/device-payload/stats'])
  async getStats() {
    try {
      const ds = this.databaseService.getDataSourceForTable('device_packets') || this.databaseService.getDataSourceForTable('devices');
      if (!ds) throw new Error('Database connection unavailable');

      const statsSql = `
        SELECT 
          COUNT(*) as "totalPackets",
          COUNT(DISTINCT dev_eui) as "uniqueDevices",
          COUNT(CASE WHEN decoded_payload IS NOT NULL AND decoded_payload::text != '{}' AND decoded_payload::text != 'null' THEN 1 END) as "decodedPackets",
          COUNT(CASE WHEN decoded_payload IS NULL OR decoded_payload::text = '{}' OR decoded_payload::text = 'null' THEN 1 END) as "undecodedPackets",
          COUNT(CASE WHEN created_at >= CURRENT_DATE THEN 1 END) as "todayPackets",
          MAX(created_at) as "lastPacketAt"
        FROM system_schema.device_packets
      `;
      const res = await ds.query(statsSql, []);
      const row = res[0] || {};
      const total = parseInt(row.totalPackets || '0', 10);
      const decoded = parseInt(row.decodedPackets || '0', 10);
      const decodeRate = total > 0 ? Math.round((decoded / total) * 100) : 0;

      return {
        success: true,
        stats: {
          totalPackets: total,
          uniqueDevices: parseInt(row.uniqueDevices || '0', 10),
          decodedPackets: decoded,
          undecodedPackets: parseInt(row.undecodedPackets || '0', 10),
          todayPackets: parseInt(row.todayPackets || '0', 10),
          decodeRate: `${decodeRate}%`,
          lastPacketAt: row.lastPacketAt || null,
        },
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  @Post(['api/plugins/device-payload/packets', 'api/v1/plugins/device-payload/packets'])
  async ingestPacket(@Body() body: IngestDevicePayloadDto) {
    if (!body?.devEui || !body?.rawPayload) {
      throw new BadRequestException('devEui and rawPayload are required');
    }

    const devEui = body.devEui.trim().replace(/[^0-9a-fA-F]/g, '').toUpperCase();
    const rawPayload = body.rawPayload.trim();
    const fPort = body.fPort !== undefined ? Number(body.fPort) : 1;
    const fCnt = body.fCnt !== undefined ? Number(body.fCnt) : 0;
    const packetType = body.packetType || 'uplink';
    const rfInfo = body.rfInfo || {};
    const rssi = body.rssi ?? rfInfo.rssi ?? null;
    const snr = body.snr ?? rfInfo.snr ?? null;
    const frequency = body.frequency ?? rfInfo.frequency ?? null;

    let decodedPayload: Record<string, any> = body.decodedPayload || {};

    if ((!body.decodedPayload || Object.keys(body.decodedPayload).length === 0) && body.autoDecode !== false) {
      try {
        const decoder = new DecoderAdapterController(this.databaseService);
        const diag = await decoder.troubleshootDecoder({
          devEui,
          payload: rawPayload,
          fPort,
        });
        if (diag.success && diag.data && typeof diag.data === 'object') {
          decodedPayload = diag.data;
        }
      } catch (e: any) {
        this.logger.debug(`Auto-decode failed during ingestion: ${e.message}`);
      }
    }

    try {
      const ds = this.databaseService.getDataSourceForTable('device_packets') || this.databaseService.getDataSourceForTable('devices');
      const insertSql = `
        INSERT INTO system_schema.device_packets (
          device_id, dev_eui, packet_type, f_port, f_cnt, raw_payload, decoded_payload, rf_info, rssi, snr, frequency
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        RETURNING *
      `;
      const res = await ds.query(insertSql, [
        body.deviceId || null,
        devEui,
        packetType,
        fPort,
        fCnt,
        rawPayload,
        JSON.stringify(decodedPayload),
        JSON.stringify(rfInfo),
        rssi,
        snr,
        frequency,
      ]);

      const inserted = res[0];

      await ds.query(
        `INSERT INTO devices.device_packets (
          device_id, dev_eui, packet_type, f_port, f_cnt, raw_payload, decoded_payload, rf_info, rssi, snr, frequency
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          body.deviceId || null,
          devEui,
          packetType,
          fPort,
          fCnt,
          rawPayload,
          JSON.stringify(decodedPayload),
          JSON.stringify(rfInfo),
          rssi,
          snr,
          frequency,
        ],
      ).catch(() => null);

      if (this.realtimeService && typeof (this.realtimeService as any).emit === 'function') {
        (this.realtimeService as any).emit('device:packet', inserted);
      }

      return {
        success: true,
        data: inserted,
      };
    } catch (err: any) {
      this.logger.error(`Failed to ingest packet: ${err.message}`);
      throw new BadRequestException(err.message);
    }
  }

  @Post([
    'api/plugins/device-payload/troubleshoot/decode',
    'api/v1/plugins/device-payload/troubleshoot/decode',
    'api/plugins/device-payload/decode-troubleshoot',
    'api/v1/plugins/device-payload/decode-troubleshoot',
  ])
  async troubleshootDecode(@Body() dto: TroubleshootDevicePayloadDto) {
    const decoder = new DecoderAdapterController(this.databaseService, this.realtimeService);
    return decoder.troubleshootDecoder({
      packetId: dto.packetId,
      payload: dto.payload,
      fPort: dto.fPort,
      devEui: dto.devEui,
      itemCode: dto.itemCode,
      fwCode: dto.fwCode,
      fwVersion: dto.fwVersion,
      scriptId: dto.scriptId,
      script: dto.script,
      updatePacket: dto.updatePacket ?? true,
    });
  }

  @Post(['api/plugins/device-payload/redecode', 'api/v1/plugins/device-payload/redecode'])
  async redecodePackets(@Body() body: { packetIds?: string[]; limit?: number; devEui?: string }) {
    const ds = this.databaseService.getDataSourceForTable('device_packets') || this.databaseService.getDataSourceForTable('devices');
    const decoder = new DecoderAdapterController(this.databaseService, this.realtimeService);

    let packetsToProcess: any[] = [];
    if (Array.isArray(body?.packetIds) && body.packetIds.length > 0) {
      packetsToProcess = await ds.query(
        `SELECT id, dev_eui as "devEui", f_port as "fPort", raw_payload as "rawPayload"
         FROM system_schema.device_packets WHERE id = ANY($1)`,
        [body.packetIds],
      );
    } else {
      const maxLimit = Math.min(100, Math.max(1, body?.limit || 20));
      const euiFilter = body?.devEui ? `AND LOWER(REPLACE(dev_eui, ':', '')) = '${body.devEui.trim().replace(/[^0-9a-fA-F]/g, '').toLowerCase()}'` : '';
      packetsToProcess = await ds.query(
        `SELECT id, dev_eui as "devEui", f_port as "fPort", raw_payload as "rawPayload"
         FROM system_schema.device_packets 
         WHERE (decoded_payload IS NULL OR decoded_payload::text = '{}' OR decoded_payload::text = 'null')
         ${euiFilter}
         ORDER BY created_at DESC LIMIT $1`,
        [maxLimit],
      );
    }

    const results = [];
    let successCount = 0;

    for (const pkt of packetsToProcess) {
      try {
        const diag = await decoder.troubleshootDecoder({
          packetId: pkt.id,
          payload: pkt.rawPayload,
          fPort: pkt.fPort,
          devEui: pkt.devEui,
          updatePacket: true,
        });
        if (diag.success) successCount++;
        results.push({
          packetId: pkt.id,
          devEui: pkt.devEui,
          success: diag.success,
          scriptName: diag.decoder?.name,
          data: diag.data,
          error: diag.errors?.[0] || null,
        });
      } catch (err: any) {
        results.push({
          packetId: pkt.id,
          devEui: pkt.devEui,
          success: false,
          error: err.message,
        });
      }
    }

    return {
      success: true,
      processed: packetsToProcess.length,
      successCount,
      failedCount: packetsToProcess.length - successCount,
      results,
    };
  }
}
