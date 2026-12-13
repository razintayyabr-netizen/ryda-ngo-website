import { Suspense } from 'react';
import NewsroomClient from './NewsroomClient';
import './newsroom.css';

export const metadata = {
  title: 'Newsroom — Updates, Statements & Reports',
  description: "Stay informed with RYDA's public statements, human rights documentation, survivor stories, emergency updates, and field reports from Cox's Bazar and Myanmar.",
  alternates: {
    canonical: 'https://rydarohingya.org/newsroom',
  },
  openGraph: {
    title: 'RYDA Newsroom — Updates, Statements & Reports',
    description: "Human rights documentation, survivor stories, emergency updates, and reports from the Rohingya Youth Development Association.",
    url: 'https://rydarohingya.org/newsroom',
    type: 'website',
  },
};

export default function NewsroomPage() {
  return (
    <Suspense fallback={
      <div className="article-loading">
        <div className="article-loading-spinner"></div>
        <p>Loading newsroom…</p>
      </div>
    }>
      <NewsroomClient />
    </Suspense>
  );
}
