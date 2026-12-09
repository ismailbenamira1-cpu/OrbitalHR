import React from 'react';

const documents = [
  ['Terms of Service', 'termsUrl'],
  ['Privacy Notice', 'privacyUrl'],
  ['Data Processing Agreement', 'dpaUrl'],
  ['Security schedule', 'scheduleUrl'],
];

const documentPath = /^\/legal\/(?:releases\/[a-zA-Z0-9._-]+\/(?:terms|privacy)\.html|company-onboarding\/[a-zA-Z0-9._-]+\/(?:agreement|security-schedule)\.md)$/;

export default function LegalDocumentLinks({release}) {
  const links = documents.filter(([, field]) => documentPath.test(release?.[field] || ''));
  if (!links.length) return null;

  return <ul aria-label="Legal documents" className="flex flex-wrap gap-3 text-sm text-indigo-700">
    {links.map(([label, field]) => (
      <li key={field}>
        <a href={release[field]} target="_blank" rel="noopener noreferrer" className="underline">{label}</a>
      </li>
    ))}
  </ul>;
}
