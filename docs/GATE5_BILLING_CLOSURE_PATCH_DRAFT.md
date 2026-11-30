# Coordinated billing closure guard
Do not deploy before both databases have closure table and tests are updated. Shared authenticatePreview covers trial, offer, checkout and portal; webhook reconciliation remains separate. Operator must provide invoice access and cancellation support after closure. Existing checkout sessions must be expired and in-flight requests reconciled before effective closure.

Replace the final return in authenticatePreview with:
```js
  if (!(user.aud === 'authenticated' && user.email_confirmed_at && /^[0-9a-f-]{36}$/i.test(user.id || ''))) return null;
  // Closure check uses the caller's RLS-scoped marker. Fail closed on lookup failure.
  const closure = await fetcher(config.url + '/rest/v1/manual_account_closures?select=user_id&user_id=eq.' + encodeURIComponent(user.id), {headers:{apikey:config.anon,Authorization:bearer},signal:AbortSignal.timeout(7500)});
  if (!closure.ok) throw Error('Closure verification unavailable');
  const markers = await closure.json();
  if (!Array.isArray(markers)) throw Error('Invalid closure response');
  return markers.length === 0 ? user.id : null;
```
