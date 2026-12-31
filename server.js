const express = require('express');
const path = require('path');

const app = express();
app.use(express.json());

const API_KEY = process.env.NEXTDNS_API_KEY;
const PROFILE_ID = process.env.NEXTDNS_PROFILE_ID;
const BASE = `https://api.nextdns.io/profiles/${PROFILE_ID}`;

// Sites that NextDNS can also block as whole apps (web + app servers)
const SERVICES = {
  'youtube.com': 'youtube',
  'tiktok.com': 'tiktok',
  'instagram.com': 'instagram',
  'facebook.com': 'facebook',
  'snapchat.com': 'snapchat',
  'whatsapp.com': 'whatsapp',
  'twitter.com': 'twitter',
  'x.com': 'twitter',
  'reddit.com': 'reddit',
  'netflix.com': 'netflix',
  'telegram.org': 'telegram',
  'discord.com': 'discord',
  'twitch.tv': 'twitch',
  'chatgpt.com': 'chatgpt'
};

const timers = new Map();

// "https://www.YouTube.com/watch" or "youtube" -> "youtube.com"
function cleanDomain(input) {
  let d = String(input).trim().toLowerCase()
    .replace(/^https?:\/\//, '')
    .split(/[/?#]/)[0]
    .replace(/^(www|m)\./, '');
  if (!d.includes('.')) {
    d = Object.keys(SERVICES).find(k => SERVICES[k] === d) || d;
  }
  return d;
}

async function nextdns(method, url, body) {
  const res = await fetch(BASE + url, {
    method,
    headers: { 'X-Api-Key': API_KEY, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body)
  });
  const text = await res.text();
  // NextDNS can report errors inside a successful response
  const ok = res.ok && !text.includes('"errors"');
  if (!ok) console.error(method, url, res.status, text);
  return ok;
}

// Add an entry, or switch it back on if it is already in the list
async function block(list, id) {
  return (await nextdns('POST', list, { id, active: true })) ||
         (await nextdns('PATCH', `${list}/${encodeURIComponent(id)}`, { active: true }));
}

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.post('/lock', async (req, res) => {
  const domain = cleanDomain(req.body.domain || '');
  const minutes = Number(req.body.minutes);

  if (!domain.includes('.') || !(minutes > 0 && minutes <= 10080)) {
    return res.status(400).json({ message: 'Enter a site like youtube.com and 1 to 10080 minutes.' });
  }

  try {
    const service = SERVICES[domain];
    const entries = [['/denylist', domain]];
    if (service) entries.push(['/parentalControl/services', service]);

    const results = [];
    for (const [list, id] of entries) results.push(await block(list, id));

    // Set the unlock timer even if only one of the two blocks worked
    if (results.some(Boolean)) {
      clearTimeout(timers.get(domain));
      timers.set(domain, setTimeout(async () => {
        for (const [list, id] of entries) {
          try {
            await nextdns('DELETE', `${list}/${encodeURIComponent(id)}`);
          } catch (err) {
            console.error('Error unlocking:', id, err);
          }
        }
      }, minutes * 60 * 1000));
    }

    if (!results.every(Boolean)) {
      return res.status(500).json({ message: 'NextDNS did not accept the whole block. Check the Render logs.' });
    }

    const what = service ? 'website and app' : 'website';
    res.json({ message: `Locked ${domain} (${what}) for ${minutes} minutes!` });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error while communicating with NextDNS.' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
