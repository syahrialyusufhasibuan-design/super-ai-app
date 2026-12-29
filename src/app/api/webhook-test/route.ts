import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  let payload: unknown = null;
  try {
    payload = await request.json();
  } catch {
    payload = null;
  }
  console.log('[webhook-test] received:', JSON.stringify(payload));
  return NextResponse.json({ ok: true, received: payload }, { status: 200 });
}
