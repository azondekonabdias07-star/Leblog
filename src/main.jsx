import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';
function useApi() {
  const [token, setToken] = useState(localStorage.token || '');
  const request = async (path, options = {}) => {
    const res = await fetch(`${API}${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Erreur serveur');
    return data;
  };
  const saveToken = t => { localStorage.token = t; setToken(t); };
  return { token, setToken: saveToken, request, logout: () => { localStorage.removeItem('token'); setToken(''); } };
}

function Auth({ api, onUser }) {
  const [mode, setMode] = useState('login'); const [error, setError] = useState('');
  const submit = async e => {
    e.preventDefault(); setError(''); const f = new FormData(e.currentTarget);
    const body = Object.fromEntries(f.entries());
    try { const data = await api.request(`/auth/${mode}`, { method: 'POST', body: JSON.stringify(body) }); api.setToken(data.token); onUser(data.user); }
    catch (err) { setError(err.message); }
  };
  return <main className="auth"><section className="hero"><span>💘 ConnectLove</span><h1>Rencontrez des personnes vraies, près de chez vous.</h1><p>Profils, swipe, matching et messagerie premium à 500 FCFA/mois.</p></section>
    <form onSubmit={submit} className="card form"><h2>{mode === 'login' ? 'Connexion' : 'Inscription'}</h2>{error && <p className="error">{error}</p>}
      {mode === 'register' && <><input name="fullName" placeholder="Nom complet" required/><input name="age" type="number" min="18" placeholder="Âge" required/><select name="gender"><option>Femme</option><option>Homme</option><option>Non-binaire</option></select></>}
      <input name="contact" placeholder="Email ou téléphone" defaultValue={mode === 'login' ? 'amina@example.com' : ''} required/><input name="password" type="password" placeholder="Mot de passe" defaultValue={mode === 'login' ? 'password123' : ''} required/>
      <button>{mode === 'login' ? 'Se connecter' : 'Créer mon profil'}</button><button type="button" className="ghost" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'Créer un compte' : 'Déjà inscrit ?'}</button>
    </form></main>;
}

function App() {
  const api = useApi(); const [user, setUser] = useState(null); const [profiles, setProfiles] = useState([]); const [matches, setMatches] = useState([]); const [tab, setTab] = useState('discover'); const [notice, setNotice] = useState('');
  const refresh = async () => { const me = await api.request('/me'); setUser(me); setProfiles(await api.request('/profiles')); setMatches(await api.request('/matches')); };
  useEffect(() => { if (api.token) refresh().catch(() => api.logout()); }, [api.token]);
  if (!api.token || !user) return <Auth api={api} onUser={setUser}/>;
  const subscribe = async provider => { const s = await api.request('/payments/simulate', { method: 'POST', body: JSON.stringify({ provider }) }); setNotice(`Abonnement activé via ${provider} jusqu'au ${new Date(s.expiresAt).toLocaleDateString()}`); refresh(); };
  const swipe = async (profileId, decision) => { const r = await api.request('/swipe', { method: 'POST', body: JSON.stringify({ profileId, decision }) }); setNotice(r.matched ? '✨ Nouveau match ! La discussion est ouverte.' : decision === 'like' ? 'Like envoyé' : 'Profil passé'); refresh(); };
  return <div><header><b>💘 ConnectLove</b><nav>{['discover','matches','profile','admin'].map(t => <button key={t} onClick={() => setTab(t)} className={tab===t?'active':''}>{t}</button>)}<button onClick={api.logout}>Sortir</button></nav></header>{notice && <p className="notice">{notice}</p>}
    {!user.hasActiveSubscription && <section className="paywall"><h2>Messagerie verrouillée 🔒</h2><p>Activez l’abonnement mensuel à <b>500 FCFA</b> pour envoyer et recevoir des messages.</p>{['MTN','Moov','Celtiis'].map(p => <button key={p} onClick={() => subscribe(p)}>{p} Money</button>)}</section>}
    {tab==='discover' && <section className="grid">{profiles.map(p => <article className="profile card" key={p.id}><img src={p.photo_url}/><h2>{p.full_name}, {p.age}</h2><p>{p.location} • {p.status}</p><p>{p.bio || 'Bio à compléter'}</p><div>{p.interests.map(i => <span className="pill" key={i}>{i}</span>)}</div><footer><button className="ghost" onClick={() => swipe(p.id,'pass')}>Pass</button><button onClick={() => swipe(p.id,'like')}>Like 💖</button></footer></article>)}</section>}
    {tab==='matches' && <Matches api={api} matches={matches} locked={!user.hasActiveSubscription}/>} {tab==='profile' && <Profile api={api} user={user} refresh={refresh}/>} {tab==='admin' && <Admin api={api} user={user}/>} </div>;
}
function Matches({ api, matches, locked }) { const [messages,setMessages]=useState([]); const [active,setActive]=useState(null); const [error,setError]=useState(''); const open=async(m)=>{setActive(m);setError('');try{setMessages(await api.request(`/messages/${m.id}`))}catch(e){setError(e.message)}}; const send=async e=>{e.preventDefault(); await api.request(`/messages/${active.id}`,{method:'POST',body:JSON.stringify({body:e.currentTarget.body.value})}); e.currentTarget.reset(); open(active)}; return <section className="chat"><aside>{matches.map(m=><button key={m.id} onClick={()=>open(m)}>💞 {m.partner.full_name}</button>)}</aside><main className="card">{locked ? <h2>Abonnement requis</h2> : error ? <p className="error">{error}</p> : active ? <><h2>{active.partner.full_name}</h2>{messages.map(x=><p className={x.sender_id===active.partner.id?'bubble':'bubble me'} key={x.id}>{x.body}</p>)}<form onSubmit={send}><input name="body" placeholder="Votre message..."/><button>Envoyer</button></form></> : <h2>Choisissez un match</h2>}</main></section> }
function Profile({ api, user, refresh }) { const save=async e=>{e.preventDefault(); const f=new FormData(e.currentTarget); await api.request('/me/profile',{method:'PUT',body:JSON.stringify({photoUrl:f.get('photoUrl'),bio:f.get('bio'),location:f.get('location'),interests:f.get('interests').split(',').map(s=>s.trim()).filter(Boolean)})}); refresh()}; return <form className="card form" onSubmit={save}><h2>Mon profil</h2><input name="photoUrl" defaultValue={user.photo_url} placeholder="URL photo"/><textarea name="bio" defaultValue={user.bio} placeholder="Bio courte"/><input name="location" defaultValue={user.location} placeholder="Localisation"/><input name="interests" defaultValue={user.interests.join(', ')} placeholder="Intérêts séparés par virgule"/><button>Enregistrer</button></form> }
function Admin({ api, user }) { const [stats,setStats]=useState(null); useEffect(()=>{ if(user.is_admin) api.request('/admin/stats').then(setStats).catch(()=>{})},[]); if(!user.is_admin) return <section className="card"><h2>Accès administrateur réservé</h2></section>; return <section className="card"><h2>Dashboard admin</h2>{stats && <div className="stats"><b>{stats.users}</b> utilisateurs <b>{stats.activeSubscriptions}</b> abonnés <b>{stats.revenueFcfa}</b> FCFA <b>{stats.matches}</b> matches</div>}</section> }
createRoot(document.getElementById('root')).render(<App/>);
