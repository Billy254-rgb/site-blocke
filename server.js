const express = require('express');
const path = require('path');

const app = express();
app.use(express.json());

const API_KEY = process.env.NEXTDNS_API_KEY;
const PROFILE_ID = process.env.NEXTDNS_PROFILE_ID;

const headers = {
  'X-Api-Key': API_KEY,
  'Content-Type': 'application/json'
};

// Extra domains mobile apps use to load videos and feeds
const APP_DOMAINS = {
  'youtube.com': ['youtube.com', 'youtu.be', 'youtubei.googleapis.com', 'googlevideo.com', 'ytimg.com'],
  'tiktok.com': ['tiktok.com', 'tiktokv.com', 'tiktokcdn.com', 'musical.ly'],
  'instagram.com': ['instagram.com', 'cdninstagram.com', 'ig.me']
};

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.post('/lock', async (req, res) => {
  let { domain, minutes } = req.body;
  if (!domain || !minutes || minutes <= 0) {
    return res.status(400).json({ message: 'Invalid domain or timer duration.' });
  }

  // Clean input (e.g., "youtube.com" -> service ID "youtube")
  domain = domain.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  const serviceId = domain.split('.')[0];
  const domainsToBlock = APP_DOMAINS[domain] || [domain];

  try {
    // 1. Block via NextDNS Parental Control Services (blocks apps + web)
    await fetch(`https://api.nextdns.io/profiles/${PROFILE_ID}/parentalControl/services`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ id: serviceId, active: true })
    });

    // 2. Also add specific app API/video domains to Denylist
    for (const d of domainsToBlock) {
      await fetch(`https://api.nextdns.io/profiles/${PROFILE_ID}/denylist`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ id: d, active: true })
      });
    }

    // 3. Schedule automatic unlock
    setTimeout(async () => {
      try {
        await fetch(`https://api.nextdns.io/profiles/${PROFILE_ID}/parentalControl/services/${encodeURIComponent(serviceId)}`, {
          method: 'DELETE',
          headers: { 'X-Api-Key': API_KEY }
        });

        for (const d of domainsToBlock) {
          await fetch(`https://api.nextdns.io/profiles/${PROFILE_ID}/denylist/${encodeURIComponent(d)}`, {
            method: 'DELETE',
            headers: { 'X-Api-Key': API_KEY }
          });
        }
      } catch (err) {
        console.error('Error unlocking:', err);
      }
    }, minutes * 60 * 1000);

    res.json({ message: `Locked ${domain} (web + app) for ${minutes} minutes!` });
  } catch (error) {
    res.status(500).json({ message: 'Error communicating with NextDNS.' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
