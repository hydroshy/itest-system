import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Query,
  Param,
  BadRequestException,
  BadGatewayException,
  HttpException,
  NotFoundException,
  Logger,
  Req,
} from '@nestjs/common';
import { DynamicDatabaseService } from '../database/dynamic-database.service';
import { RdTestingDeviceEntity } from '../core-models/rd-testing-device.entity';
import { ChirpstackNetworkServerEntity } from '../core-models/chirpstack-network-server.entity';
import { DecoderAdapterController } from './decoder.adapter.controller';
import { randomUUID } from 'crypto';

@Controller()
export class RdTestingAdapterController {
  private readonly logger = new Logger(RdTestingAdapterController.name);

  constructor(private readonly databaseService: DynamicDatabaseService) {}

  @Get(['api/plugins/rd-testing/status', 'api/v1/plugins/rd-testing/status'])
  async getStatus() {
    return {
      plugin: 'rd-testing',
      status: 'online',
      version: '1.0.0',
      description: 'R&D Product Testing & Flexible Registration Flow (LoRaWAN & Sigfox)',
      timestamp: new Date().toISOString(),
    };
  }

  @Get(['api/plugins/rd-testing/devices', 'api/v1/plugins/rd-testing/devices'])
  async getDevices(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('connectivity') connectivity?: string,
    @Query('q') q?: string,
  ) {
    const repo = this.databaseService.getRepositoryForTable('rd_testing_devices', RdTestingDeviceEntity);
    const pageNum = Math.max(1, parseInt(page || '1', 10));
    const pageSize = Math.min(100, Math.max(1, parseInt(limit || '20', 10)));
    const skip = (pageNum - 1) * pageSize;

    const queryBuilder = repo.createQueryBuilder('d');

    if (connectivity) {
      queryBuilder.andWhere('d.connectivity = :connectivity', { connectivity });
    }

    if (q && q.trim()) {
      const kw = `%${q.trim().toLowerCase()}%`;
      queryBuilder.andWhere(
        '(LOWER(d.deviceName) LIKE :kw OR LOWER(d.devEui) LIKE :kw OR LOWER(d.itemCode) LIKE :kw OR LOWER(d.serialNumber) LIKE :kw)',
        { kw },
      );
    }

    queryBuilder.orderBy('d.createdAt', 'DESC');
    queryBuilder.skip(skip).take(pageSize);

    const [items, total] = await queryBuilder.getManyAndCount();

    return {
      success: true,
      data: items,
      total,
      page: pageNum,
      limit: pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  @Get(['api/plugins/rd-testing/devices/:id', 'api/v1/plugins/rd-testing/devices/:id'])
  async getDeviceById(@Param('id') id: string) {
    const repo = this.databaseService.getRepositoryForTable('rd_testing_devices', RdTestingDeviceEntity);
    const device = await repo.findOne({ where: { id } });
    if (!device) {
      throw new NotFoundException(`R&D Testing Device with ID '${id}' not found`);
    }
    return {
      success: true,
      data: device,
    };
  }

  @Post(['api/plugins/rd-testing/devices/:id/refresh-status', 'api/v1/plugins/rd-testing/devices/:id/refresh-status'])
  async refreshDeviceStatus(@Param('id') id: string) {
    const repo = this.databaseService.getRepositoryForTable('rd_testing_devices', RdTestingDeviceEntity);
    const device = await repo.findOne({ where: { id } });
    if (!device) throw new NotFoundException(`R&D Testing Device with ID '${id}' not found`);

    if (device.connectivity !== 'LoRaWAN' || !device.serverId || !device.devEui) {
      return { success: true, data: { id: device.id, networkStatus: device.status || 'UNKNOWN' } };
    }

    const serverRepo = this.databaseService.getRepositoryForTable('network_servers', ChirpstackNetworkServerEntity);
    const server = await serverRepo.findOne({ where: { id: device.serverId, isActive: true } });
    if (!server) throw new BadRequestException('Không tìm thấy Network Server đang hoạt động');

    const response = await fetch(`${server.apiUrl.replace(/\/+$/, '')}/api/devices/${encodeURIComponent(device.devEui)}`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${server.apiToken}` },
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 404) {
      device.status = 'NOT_FOUND';
    } else if (!response.ok) {
      throw new BadRequestException(`Không thể đồng bộ trạng thái Network Server (HTTP ${response.status})`);
    } else {
      const payload: any = await response.json();
      device.status = payload?.device?.isDisabled ? 'DISABLED' : 'ACTIVE';
    }
    device.updatedAt = new Date();
    await repo.save(device);
    return { success: true, data: { id: device.id, networkStatus: device.status } };
  }

  @Put(['api/plugins/rd-testing/devices/:id', 'api/v1/plugins/rd-testing/devices/:id'])
  async updateDevice(@Param('id') id: string, @Body() body: any) {
    const repo = this.databaseService.getRepositoryForTable('rd_testing_devices', RdTestingDeviceEntity);
    const device = await repo.findOne({ where: { id } });
    if (!device) {
      throw new NotFoundException(`R&D Testing Device with ID '${id}' not found`);
    }
    if (body.deviceName !== undefined) device.deviceName = String(body.deviceName).trim();
    if (body.connectivity !== undefined) device.connectivity = String(body.connectivity).trim();
    if (body.fwVersion !== undefined) device.fwVersion = body.fwVersion;
    if (body.fwCode !== undefined) device.fwCode = body.fwCode;
    if (body.hwVersion !== undefined) device.hwVersion = body.hwVersion;
    if (body.meVersion !== undefined) device.meVersion = body.meVersion;
    if (body.itemCode !== undefined) device.itemCode = body.itemCode;
    if (body.serialNumber !== undefined) device.serialNumber = body.serialNumber;
    if (body.regionCode !== undefined) device.regionCode = body.regionCode;
    if (body.deviceClass !== undefined) device.deviceClass = body.deviceClass;
    if (body.sensorType !== undefined) device.sensorType = body.sensorType;
    if (body.status !== undefined) device.status = body.status;
    if (body.metadata !== undefined) {
      device.metadata = { ...(device.metadata || {}), ...body.metadata };
    }
    device.updatedAt = new Date();
    const updated = await repo.save(device);
    return {
      success: true,
      message: 'Cập nhật thiết bị R&D thành công',
      data: updated,
    };
  }

  @Delete(['api/plugins/rd-testing/devices/:id', 'api/v1/plugins/rd-testing/devices/:id'])
  async deleteDevice(@Param('id') id: string) {
    const repo = this.databaseService.getRepositoryForTable('rd_testing_devices', RdTestingDeviceEntity);
    const device = await repo.findOne({ where: { id } });
    if (!device) {
      throw new NotFoundException(`R&D Testing Device with ID '${id}' not found`);
    }

    let networkDeleted = false;
    let networkMessage = '';
    if (device.connectivity === 'LoRaWAN' && device.serverId && device.devEui) {
      const serverRepo = this.databaseService.getRepositoryForTable('network_servers', ChirpstackNetworkServerEntity);
      const server = await serverRepo.findOne({ where: { id: device.serverId } });
      if (!server?.apiUrl || !server.apiToken) {
        throw new BadRequestException('Network Server không còn cấu hình, không thể xóa thiết bị');
      }
      const cleanDevEui = String(device.devEui).replace(/[^0-9a-fA-F]/g, '').toLowerCase();
      if (!cleanDevEui) {
        throw new BadRequestException('DevEUI thiết bị không hợp lệ, không thể xóa trên Network Server');
      }
      const serverUrl = server.apiUrl.replace(/\/+$/, '');
      const headers = {
        Accept: 'application/json',
        Authorization: `Bearer ${server.apiToken}`,
        'Grpc-Metadata-Authorization': `Bearer ${server.apiToken}`,
      };
      let res: Response;
      try {
        res = await fetch(`${serverUrl}/api/devices/${cleanDevEui}`, {
          method: 'DELETE',
          headers,
          signal: AbortSignal.timeout(8000),
        });
      } catch (err: any) {
        throw new BadGatewayException(`Không thể kết nối Network Server để xóa thiết bị: ${err?.message || err}`);
      }
      const body = (await res.text().catch(() => '')).slice(0, 300);
      if (res.status === 404) {
        networkMessage = `Thiết bị không tồn tại trên Network Server (HTTP 404)${body ? `: ${body}` : ''}`;
      } else if (res.status === 200 || res.status === 204) {
        networkDeleted = true;
        networkMessage = `Đã xóa thiết bị trên Network Server (HTTP ${res.status})`;
      } else {
        throw new BadGatewayException(
          `Xóa thiết bị trên Network Server thất bại (HTTP ${res.status})${body ? `: ${body}` : ''}`,
        );
      }
    }

    await repo.delete(id);
    return {
      success: true,
      networkDeleted,
      message: `Đã xóa thiết bị R&D ID: ${id}${networkMessage ? `. ${networkMessage}` : ''}`,
    };
  }

  @Post(['api/plugins/rd-testing/register-device-flow', 'api/v1/plugins/rd-testing/register-device-flow'])
  async registerDeviceFlow(@Body() body: any, @Req() request?: any) {
    try {
      // Step 1: Device Name & Connectivity
      const deviceName = (body?.deviceName || body?.device_name || '').trim();
      const connectivity = (body?.connectivity || 'LoRaWAN').trim();
      if (!deviceName) {
        throw new BadRequestException('Tên thiết bị (Device Name) là bắt buộc cho kiểm thử R&D');
      }

      // Step 2: Cable Readback Registers (Optional Serial Number, strictly no SO/WA required)
      const fwVersion = (body?.fwVersion || body?.FW_VERSION || '').trim() || null;
      const fwCode = (body?.fwCode || body?.FW_CODE || '').trim() || null;
      const hwVersion = String(body?.hwVersion ?? body?.HW_VERSION ?? '').trim() || null;
      const meVersion = (body?.meVersion || body?.ME_VERSION || '').trim() || null;
      const devEui = (body?.devEui || body?.deviceEUI || '').trim().replace(/[^0-9a-fA-F]/g, '').toUpperCase() || null;
      const appEui = (body?.appEui || body?.LRW_appEUI || '').trim().replace(/[^0-9a-fA-F]/g, '').toUpperCase() || null;
      const appKey = (body?.appKey || body?.LRW_appKey || '').trim().replace(/[^0-9a-fA-F]/g, '').toUpperCase() || null;
      const itemCode = (body?.itemCode || body?.ITEM_CODE || '').trim() || null;
      const serialNumber = (body?.serialNumber || body?.SERIAL_NUMBER || '').trim() || null;
      // Frontend sends labels like "5: EU868" / "0: Class A"; strip numeric prefix.
      const regionCode = (body?.regionCode || '1: AS923-1').trim().replace(/^\d+\s*:\s*/, '').trim();
      const deviceClass = (body?.deviceClass || '0: Class A').trim().replace(/^\d+\s*:\s*/, '').trim();

      const registeredBy = (
        request?.user?.username ||
        request?.user?.name ||
        body?.registeredBy ||
        'tester'
      ).trim();

      // Step 3: Network Server Registration (ChirpStack for LoRaWAN or Sigfox Adapter)
      const serverId = (body?.serverId || '').trim();
      let tenantId = '';
      let applicationId = '';
      let deviceProfileId = (body?.deviceProfileId || '').trim();
      let networkRegistrationResult: any = { status: 'SKIPPED' };

      if (connectivity === 'LoRaWAN') {
        if (!serverId) {
          throw new BadRequestException('Chọn Network Server hợp lệ');
        }
        const serverRepo = this.databaseService.getRepositoryForTable('network_servers', ChirpstackNetworkServerEntity);
        const serverRecord = await serverRepo.findOne({ where: { id: serverId, isActive: true } });
        if (!serverRecord?.applicationId?.trim()) {
          throw new BadRequestException('Server chưa cấu hình Application Testing Unit mặc định');
        }
        tenantId = serverRecord.tenantId || '';
        applicationId = serverRecord.applicationId.trim();
        const serverUrl = serverRecord.apiUrl.replace(/\/+$/, '');
        const apiToken = serverRecord.apiToken;
        if (!devEui || !serverUrl || !apiToken) {
          throw new BadRequestException('Thiếu thông tin thiết bị hoặc Network Server');
        }
        try {
              // 1. Fetch available device profiles if deviceProfileId is missing
              if (!deviceProfileId && tenantId) {
                const dpRes = await fetch(
                  `${serverUrl}/api/device-profiles?limit=50&tenantId=${encodeURIComponent(tenantId)}`,
                  {
                    headers: { Accept: 'application/json', Authorization: `Bearer ${apiToken}` },
                    signal: AbortSignal.timeout(8000),
                  },
                );
                if (dpRes.ok) {
                  const dpData: any = await dpRes.json();
                  const profiles = Array.isArray(dpData?.result) ? dpData.result : [];
                  const normalizeRegion = (value: unknown) => String(value || '').toUpperCase().replace(/[-_\s]/g, '');
                  const region = normalizeRegion(regionCode);
                  const classCode = deviceClass.toUpperCase().replace(/^CLASS[_\s-]?/, '').trim();
                  const targetClass = ['B', '1'].includes(classCode) ? 'B' : ['C', '2'].includes(classCode) ? 'C' : 'A';
                  const baseReg = regionCode.trim().toUpperCase();
                  const nameTargets = Array.from(new Set([`${baseReg}_${targetClass}`, `${baseReg}-${targetClass}`, `${baseReg} ${targetClass}`, `${baseReg}_CLASS_${targetClass}`]));
                  const isTenantOk = (p: any) => !p.tenantId || !tenantId ||
                    String(p.tenantId).trim().toLowerCase() === String(tenantId).trim().toLowerCase();
                  const nameMatches = profiles.filter((p: any) =>
                    String(p.id || '').trim() && isTenantOk(p) &&
                    nameTargets.some((t) => String(p.name || '').toUpperCase().includes(t)),
                  );
                  const matched = nameMatches.find((p: any) => nameTargets.includes(String(p.name || '').trim().toUpperCase())) || nameMatches[0] ||
                    profiles.find((p: any) => {
                      if (!String(p.id || '').trim() || !isTenantOk(p)) return false;
                      const pr = normalizeRegion(p.region);
                      return pr === region || (pr.replace(/[^A-Z0-9]/g, '').startsWith(region.replace(/[^A-Z0-9]/g, '').replace(/-\d+$/, '')));
                    });
                  if (!matched) {
                    throw new BadRequestException(`Không tìm thấy Device Profile cho region ${regionCode} class ${targetClass} trên Network Server`);
                  }
                  deviceProfileId = matched.id;
                }
              }

              // 2. Register Device on ChirpStack v4
              const createDevicePayload = {
                device: {
                  devEui,
                  name: deviceName,
                  description: `R&D Testing Device registered by ${registeredBy}`,
                  applicationId,
                  deviceProfileId: deviceProfileId || undefined,
                  isDisabled: false,
                  skipFcntCheck: true,
                },
              };

              const createRes = await fetch(`${serverUrl}/api/devices`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Accept: 'application/json',
                  Authorization: `Bearer ${apiToken}`,
                },
                body: JSON.stringify(createDevicePayload),
                signal: AbortSignal.timeout(8000),
              });

              // 3. Register Keys (OTAA appKey)
              if ((createRes.ok || createRes.status === 409) && appKey) {
                await fetch(`${serverUrl}/api/devices/${encodeURIComponent(devEui)}/keys`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    Authorization: `Bearer ${apiToken}`,
                  },
                  body: JSON.stringify({
                    deviceKeys: {
                      devEui,
                      nwkKey: appKey,
                      appKey,
                    },
                  }),
                  signal: AbortSignal.timeout(8000),
                }).catch(() => null);
              }

              let createErrorBody = '';
              if (!createRes.ok && createRes.status !== 409) {
                createErrorBody = (await createRes.text().catch(() => '')).slice(0, 1000);
              }
              let createErrorData: any = createErrorBody || undefined;
              try {
                if (createErrorBody) createErrorData = JSON.parse(createErrorBody);
              } catch { /* keep raw text */ }

              networkRegistrationResult = {
                status: createRes.ok ? 'SUCCESS' : createRes.status === 409 ? 'ALREADY_EXISTS' : 'FAILED',
                httpStatus: createRes.status,
                server: serverRecord.name,
                ...(createErrorBody ? { errorBody: createErrorBody } : {}),
              };
              if (networkRegistrationResult.status === 'FAILED') {
                const remoteMessage = typeof createErrorData === 'object' && createErrorData
                  ? (createErrorData.message || createErrorData.error)
                  : createErrorData;
                networkRegistrationResult.message = remoteMessage
                  ? `ChirpStack HTTP ${createRes.status}: ${String(remoteMessage)}`
                  : `ChirpStack trả HTTP ${createRes.status}: ${createErrorBody || '(không có body)'}`;
              }
            } catch (err: any) {
              this.logger.warn(`Network server registration failed: ${err.message}`);
              networkRegistrationResult = { status: 'ERROR', message: err.message };
            }
        if (!['SUCCESS', 'ALREADY_EXISTS'].includes(networkRegistrationResult.status)) {
          throw new HttpException(
            {
              message: networkRegistrationResult.message || 'Đăng ký Network Server thất bại',
              networkRegistrationResult,
            },
            Number(networkRegistrationResult.httpStatus) || 400,
          );
        }
      } else if (connectivity === 'Sigfox') {
        networkRegistrationResult = {
          status: 'SUCCESS',
          protocol: 'Sigfox',
          note: 'Sigfox PAC / ID metadata acknowledged for R&D troubleshooting',
        };
      }

      // Save to rd_testing_devices table
      const repo = this.databaseService.getRepositoryForTable('rd_testing_devices', RdTestingDeviceEntity);
      const recordId = randomUUID();

      const rdDevice = repo.create({
        id: recordId,
        deviceName,
        connectivity,
        fwVersion,
        fwCode,
        hwVersion,
        meVersion,
        devEui,
        appEui,
        appKey,
        itemCode,
        serialNumber,
        regionCode,
        deviceClass,
        sensorType: null,
        registeredBy,
        registeredAt: new Date(),
        serverId: serverId || null,
        tenantId: tenantId || null,
        applicationId: applicationId || null,
        deviceProfileId: deviceProfileId || null,
        status: 'ACTIVE',
        metadata: {
          rawRegisters: body?.rawRegisters || {},
          registrationResult: networkRegistrationResult,
        },
      });

      const saved = await repo.save(rdDevice);
      this.logger.log(`Created R&D testing device: ${saved.deviceName} (${saved.connectivity}) ID=${saved.id}`);

      return {
        success: true,
        message: 'Đăng ký thiết bị R&D thành công',
        device: saved,
        networkResult: networkRegistrationResult,
      };
    } catch (err: any) {
      this.logger.error(`Error in registerDeviceFlow: ${err.message}`);
      if (err instanceof HttpException) throw err;
      throw new BadRequestException(err.message || 'Lỗi đăng ký thiết bị R&D');
    }
  }

  @Get(['api/plugins/rd-testing/troubleshoot/uplinks', 'api/v1/plugins/rd-testing/troubleshoot/uplinks'])
  async getTroubleshootUplinks(
    @Query('devEui') devEui?: string,
    @Query('startTime') startTime?: string,
    @Query('endTime') endTime?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const pageNum = Math.max(1, parseInt(page || '1', 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(limit || '40', 10) || 40));
    const offset = (pageNum - 1) * pageSize;

    if (!devEui || !devEui.trim()) {
      throw new BadRequestException('devEui is required');
    }
    // Older callers (and legacy E2E) omit the range; default to all history.
    const startMs = startTime ? Date.parse(startTime) : Date.parse('1970-01-01T00:00:00.000Z');
    const endMs = endTime ? Date.parse(endTime) : Date.parse('2100-01-01T00:00:00.000Z');
    if ([startMs, endMs].some((n) => !Number.isFinite(n))) {
      throw new BadRequestException('startTime and endTime must be valid ISO8601 timestamps');
    }
    if (startMs > endMs) {
      throw new BadRequestException('startTime must be less than or equal to endTime');
    }

    // Normalize in app code only. Wrapping dev_eui in LOWER/REPLACE kills index usage.
    const cleanEui = devEui.trim().toLowerCase().replace(/:/g, '');
    const startIso = new Date(startMs).toISOString();
    const endIso = new Date(endMs).toISOString();

    try {
      const ds = this.databaseService.getDataSourceForTable('device_packets') || this.databaseService.getDataSourceForTable('devices');
      if (!ds) throw new Error('Database connection unavailable');

      const where = `dev_eui = $1 AND created_at >= $2::timestamptz AND created_at < $3::timestamptz`;
      const baseParams = [cleanEui, startIso, endIso];
      const countRes = await ds.query(`SELECT COUNT(*)::int AS total FROM devices.device_packets WHERE ${where}`, baseParams);
      const total = Number(countRes[0]?.total || 0);
      const totalPages = Math.ceil(total / pageSize);

      const selectSql = `
        SELECT id, f_port as "fPort", f_cnt as "fCnt", raw_payload as "rawPayload",
               COALESCE(decoded_payload, '{}'::jsonb) as "decodedPayload", rssi, snr,
               COALESCE(frequency, ROUND((rf_info->>'frequency')::numeric / 1000000, 3)) AS "frequency",
               created_at as "createdAt"
        FROM devices.device_packets
        WHERE ${where}
        ORDER BY created_at DESC, id DESC
        LIMIT $${baseParams.length + 1} OFFSET $${baseParams.length + 2}`;
      let rows = await ds.query(selectSql, [...baseParams, pageSize, offset]);

      // Decode-on-read: only rows with empty decoded payload. Script resolved once per device.
      const decodeErrors = new Map<string, string>();
      const pending = rows.filter((r: any) => {
        const d = r.decodedPayload;
        return d === null || d === undefined || typeof d !== 'object' || Object.keys(d).length === 0;
      });
      if (pending.length > 0) {
        try {
          const decoder = new DecoderAdapterController(this.databaseService);
          const rdRows = await ds.query(
            `SELECT "itemCode", "fwCode", "fwVersion" FROM system_schema.rd_testing_devices
             WHERE LOWER(REPLACE("devEui", ':', '')) = $1 LIMIT 1`,
            [cleanEui],
          );
          const deviceMeta = rdRows[0] || {};
          const resolved = await decoder.resolveDecoderScript({
            itemCode: deviceMeta.itemCode,
            fwCode: deviceMeta.fwCode,
            fwVersion: deviceMeta.fwVersion,
            longFw: deviceMeta.fwVersion,
          });
          const script = resolved.matched;
          if (!script || !script.script) {
            const reason = `No active decoder script for itemCode=${deviceMeta.itemCode || ''}, fwCode=${deviceMeta.fwCode || ''}`;
            pending.forEach((r: any) => decodeErrors.set(String(r.id), reason));
          } else {
            const updates: Array<{ id: string; val: any }> = [];
            for (const row of pending) {
              try {
                const result = decoder.executeSandboxScript(script.script, {
                  payload: row.rawPayload,
                  fPort: row.fPort ?? 1,
                  inputFormat: script.input_format === 'base64' ? 'base64' : 'hex',
                  timeoutMs: 3000,
                });
                if (!result.success || !result.data || typeof result.data !== 'object' || Object.keys(result.data).length === 0) {
                  decodeErrors.set(String(row.id), result.errors?.join('; ') || 'Decoder returned empty payload');
                  continue;
                }
                // Ignore warnings-only results; require actual decoded keys; preserve uppercase keys verbatim.
                updates.push({ id: String(row.id), val: result.data });
              } catch (err: any) {
                decodeErrors.set(String(row.id), err.message || 'Decoder sandbox failed');
              }
            }
            if (updates.length > 0) {
              const valuesSql = updates.map((_, i) => `($${i * 2 + 1}, $${i * 2 + 2}::jsonb)`).join(', ');
              const flat = updates.flatMap((u) => [u.id, JSON.stringify(u.val)]);
              await ds.query(
                `UPDATE devices.device_packets AS p
                 SET decoded_payload = v.val, payload_decoded = v.val
                 FROM (VALUES ${valuesSql}) AS v(id, val)
                 WHERE p.id = v.id::uuid
                   AND (p.decoded_payload IS NULL OR p.decoded_payload::text IN ('{}','null'))`,
                flat,
              );
            }
          }
        } catch (err: any) {
          this.logger.warn(`Decode-on-read failed for ${cleanEui}: ${err.message}`);
          pending.forEach((r: any) => {
            if (!decodeErrors.has(String(r.id))) decodeErrors.set(String(r.id), err.message || 'Decode-on-read failed');
          });
        }
        // Re-select page so response reflects freshly written decoded payloads.
        rows = await ds.query(selectSql, [...baseParams, pageSize, offset]);
      }

      const data = rows.map((r: any) => {
        const { id, ...rest } = r;
        const error = decodeErrors.get(String(id));
        return error ? { ...rest, decodeError: error } : rest;
      });

      return {
        success: true,
        data,
        count: data.length,
        total,
        totalPages,
        page: pageNum,
        limit: pageSize,
      };
    } catch (err: any) {
      this.logger.error(`Error querying R&D troubleshoot uplinks: ${err.message}`);
      throw new BadRequestException(err.message || 'Failed to query uplinks');
    }
  }

  @Post(['api/plugins/rd-testing/troubleshoot/decode', 'api/v1/plugins/rd-testing/troubleshoot/decode'])
  async troubleshootDecode(@Body() body: any) {
    const decoder = new DecoderAdapterController(this.databaseService);
    return decoder.troubleshootDecoder({
      packetId: body.packetId,
      payload: body.payload || body.rawPayload,
      fPort: body.fPort,
      devEui: body.devEui,
      deviceId: body.deviceId,
      itemCode: body.itemCode,
      fwCode: body.fwCode,
      fwVersion: body.fwVersion,
      sku: body.sku,
      longFw: body.longFw,
      scriptId: body.scriptId,
      script: body.script,
      inputFormat: body.inputFormat,
      updatePacket: body.updatePacket,
    });
  }
}
