// Clé du club pour les robots (GitHub Actions) : lue dans la base Supabase avec le jeton du robot
// (secret ESN_PUSH_TOKEN), jamais écrite dans le dépôt. Module seulement (rien n'est affiché) : le déploiement
// l'écrit directement dans son environnement masqué (.github/workflows/deploy.yml).
import { PUSH_API } from '../src/lib/pushApi.ts';

export async function robotClubKey(token = process.env.ESN_PUSH_TOKEN ?? '') {
  if (process.env.ESN_CODE) return process.env.ESN_CODE;
  if (!token) throw new Error('clé du club absente (ni ESN_CODE ni jeton du robot)');
  const res = await fetch(`${PUSH_API.url}/esn_robot_club_key`, {
    method: 'POST',
    headers: { apikey: PUSH_API.key, Authorization: `Bearer ${PUSH_API.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_token: token }),
  });
  if (!res.ok) throw new Error(`clé du club : ${res.status}`);
  const key = await res.json();
  if (typeof key !== 'string' || !key) throw new Error('clé du club absente de la base');
  return key;
}
