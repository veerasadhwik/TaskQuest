// Supabase Edge Function: sync-operations
// Batch endpoint matching API Specification Section 13.1.
// Validates authenticated user and delegates each operation idempotently to sync_single_operation.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.47.10';

interface SyncOpInput {
  operation_id: string;
  entity_type: string;
  operation_type: string;
  entity_id: string;
  payload: Record<string, unknown>;
  base_updated_at?: string | null;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ success: false, error: { code: 'INVALID_INPUT', message: 'POST required' } }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return new Response(JSON.stringify({ success: false, error: { code: 'UNAUTHORIZED', message: 'Missing auth token' } }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const supabase = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return new Response(JSON.stringify({ success: false, error: { code: 'UNAUTHORIZED', message: 'Invalid session' } }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const body = (await req.json().catch(() => null)) as { operations?: SyncOpInput[] } | null;
  if (!body || !Array.isArray(body.operations)) {
    return new Response(JSON.stringify({ success: false, error: { code: 'INVALID_INPUT', message: 'operations array required' } }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const results = [];
  for (const op of body.operations) {
    const { data, error } = await supabase.rpc('sync_single_operation', {
      p_operation_id: op.operation_id,
      p_entity_type: op.entity_type,
      p_operation_type: op.operation_type,
      p_entity_id: op.entity_id,
      p_payload: op.payload ?? {},
      p_base_updated_at: op.base_updated_at ?? null,
    });

    if (error) {
      results.push({
        operation_id: op.operation_id,
        status: 'retry_required',
        error: error.message,
      });
    } else {
      results.push(data);
    }
  }

  return new Response(JSON.stringify({ success: true, results }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
