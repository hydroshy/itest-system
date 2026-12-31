/**
 * Shared mock DS for ChirpStack DUT cleanup tests v4 (real schema columns only).
 */
export function makeCleanupMock(opts: {
  batchId: string;
  sessionId: string;
  registrations: any[];
  items: any[];
  sessions?: any[];
  globalRefRows?: any[];
  globalRefBatchRows?: any[];
  activeServers?: any[];
  order?: string[];
  csCalls?: string[];
  rollback?: boolean;
  failOn?: string[];
  postCommitRegistration?: any[];
}) {
  const order = opts.order || [];
  const csCalls = opts.csCalls || [];
  const ds: any = {
    transaction: async (fn: any) => {
      const out = await fn(ds);
      if (!opts.rollback) order.push('COMMIT');
      else { order.push('ROLLBACK'); throw new Error('MOCK_ROLLBACK'); }
      return out;
    },
    query: async (sql: string, params: any[] = []) => {
      if (!Array.isArray(params)) params = [];
      for (const frag of opts.failOn || []) if (sql.includes(frag)) throw new Error(`MOCK_DB_FAIL:${frag}`);
      if (sql.includes('SELECT r.id, r.dev_eui, r.serial_number, r.is_reference')) {
        return opts.registrations.filter(r => (params[0] || []).includes(r.dev_eui.toLowerCase()));
      }
      if (sql.includes('SELECT dev_eui FROM system_schema.device_test_registrations WHERE is_reference = true')) {
        return opts.registrations.filter(r => r.is_reference === true).map(r => ({ dev_eui: r.dev_eui }));
      }
      if (sql.includes('FROM system_schema.device_test_batch_items') && sql.includes('reference_devices_data') && !sql.includes('JOIN')) {
        return opts.globalRefRows !== undefined ? opts.globalRefRows
          : (opts.items || []).filter(i => i.reference_dev_eui !== undefined || i.reference_devices_data !== undefined);
      }
      if (sql.includes('SELECT reference_devices FROM system_schema.device_test_batches')) {
        return opts.globalRefBatchRows || [];
      }
      if (sql.includes("s.status = 'RUNNING'") && sql.includes('s.id <> $1')) {
        return (opts.items || []).filter(i => i.session_id !== params[0] && i.session_status === 'RUNNING');
      }
      if (/DELETE\s+FROM\s+system_schema\.device_test_registrations/i.test(sql)) {
        order.push('LOCAL_DELETE');
        for (let i = opts.registrations.length - 1; i >= 0; i--) {
          const r = opts.registrations[i];
          if (r.is_reference || (params[2] || []).includes(r.dev_eui.toLowerCase())) continue;
          if ((params[0] || []).includes(r.id) || (params[1] || []).includes(r.dev_eui.toLowerCase())) opts.registrations.splice(i, 1);
        }
        return [];
      }
      if (sql.includes('SELECT * FROM system_schema.device_test_batches')) {
        return [{ id: opts.batchId, batch_code: 'B-TEST', created_by: 'user1', status: 'RUNNING',
          started_at: new Date(Date.now() - 100000), duration_seconds: 100, item_code: 'ITEM' }];
      }
      if (sql.includes('FROM system_schema.device_test_batch_sessions') && sql.includes('LOWER(created_by)')) {
        return (opts.sessions || []).filter(s => s.created_by.toLowerCase() === String(params[1] || '').toLowerCase());
      }
      if (sql.includes('SELECT * FROM system_schema.device_test_batch_items')) return opts.items.filter(i => i.batch_id === params[0]);
      if (sql.includes('DELETE FROM system_schema.device_test_batch_items')) { opts.items.length = 0; return []; }
      if (sql.includes('UPDATE system_schema.device_test_batch_sessions') || sql.includes('UPDATE system_schema.device_test_batch_items')) return [];
      if (sql.includes('device_packets')) return [];
      if (sql.includes('v_list_device_testing')) return opts.registrations;
      if (sql.includes('so_test_batches')) return [];
      if (sql.includes('traceability_manager.traceability_device')) return [{ id: 'trace-1' }];
      if (sql.includes('lorawan_chirpstack.network_servers')) {
        order.push('CS_ACTIVE_SERVER');
        return opts.activeServers !== undefined ? opts.activeServers
          : [{ id: 'ns-1', api_url: 'https://chirpstack.local', api_token: 'SECRET_TOKEN_MUST_NOT_LEAK', application_id: 'app-itest-001' }];
      }
      if (sql.includes('SELECT id, is_reference FROM system_schema.device_test_registrations')) {
        return opts.postCommitRegistration !== undefined ? opts.postCommitRegistration : [];
      }
      if (sql.includes('SELECT 1 FROM system_schema.device_test_batch_items bi') && sql.includes('LIMIT 1')) {
        return (opts.items || []).filter(i => i.session_status === 'RUNNING' && (i.dev_eui === params[0] || i.reference_dev_eui === params[1]));
      }
      if (sql.includes('SELECT 1 FROM system_schema.device_test_batch_items') && sql.includes('reference_dev_eui') && sql.includes('LIMIT 1')) {
        return (opts.items || []).filter(i => i.reference_dev_eui === params[0]);
      }
      return [];
    },
  };
  return { ds, order, csCalls };
}
