import { NextResponse } from 'next/server';
import { handleUpload } from '@vercel/blob/client';
import { isValidWriterToken } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      return NextResponse.json({ error: 'Vercel Blob is not configured on this server.' }, { status: 503 });
    }

    const body = await request.json();

    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        let token = request.headers.get('x-writer-token') || '';
        if (!token && clientPayload) {
          try {
            const parsed = JSON.parse(clientPayload);
            token = parsed?.token || '';
          } catch {}
        }
        if (!isValidWriterToken(token)) {
          throw new Error('Unauthorized: Invalid writer access token');
        }
        return {
          allowedContentTypes: [
            'image/jpeg', 'image/jpg', 'image/png', 'image/webp',
            'image/gif', 'image/avif', 'image/heic', 'image/heif',
          ],
          maximumSizeInBytes: 50 * 1024 * 1024, // 50 MB direct to Blob
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async () => {},
    });

    return NextResponse.json(jsonResponse);
  } catch (error) {
    const msg = error?.message || 'Direct upload token error';
    const status = msg.toLowerCase().includes('unauthorized') ? 401 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
