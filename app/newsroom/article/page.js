'use client';

import { useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';

function RedirectContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const id = searchParams.get('id');

  useEffect(() => {
    let active = true;
    async function go() {
      if (!id) {
        router.replace('/newsroom');
        return;
      }
      try {
        const res = await fetch(`/api/posts?id=${encodeURIComponent(id)}`);
        if (res.ok && active) {
          const post = await res.json();
          if (post?.slug || post?.id) {
            router.replace(`/${encodeURIComponent(post.slug || post.id)}`);
            return;
          }
        }
      } catch {}
      if (active) {
        router.replace(`/${encodeURIComponent(id)}`);
      }
    }
    go();
    return () => { active = false; };
  }, [id, router]);

  return (
    <div className="article-loading">
      <div className="article-loading-spinner"></div>
      <p>Redirecting to article…</p>
    </div>
  );
}

export default function ArticleRedirectPage() {
  return (
    <Suspense fallback={
      <div className="article-loading">
        <div className="article-loading-spinner"></div>
        <p>Loading…</p>
      </div>
    }>
      <RedirectContent />
    </Suspense>
  );
}
