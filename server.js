const express = require('express');
const path = require('path');

const app = express();
app.use(express.json());

const API_KEY = process.env.NEXTDNS_API_KEY;
const PROFILE_ID = process.env.NEXTDNS_PROFILE_ID;

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.post('/lock', async (req, res) => {
  const { domain, minutes } = req.body;

  if (!domain || !minutes || minutes <= 0) {
    return res.status(400).json({ message: 'Invalid domain or timer duration.' });
  }

  try {
    const blockRes = await fetch(`https://api.nextdns.io/profiles/${PROFILE_ID}/denylist`, {
      method: 'POST',
      headers: {
        'X-Api-Key': API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ id: domain, active: true })
    });

    if (!blockRes.ok) {
      return res.status(500).json({ message: 'Failed to block domain on NextDNS.' });
    }

    setTimeout(async () => {
      try {
        await fetch(`https://api.nextdns.io/profiles/${PROFILE_ID}/denylist/${encodeURIComponent(domain)}`, {
          method: 'DELETE',
          headers: { 'X-Api-Key': API_KEY }
        });
      } catch (err) {
        console.error('Error unlocking domain:', err);
      }
    }, minutes * 60 * 1000);

    res.json({ message: `Locked ${domain} for ${minutes} minutes!` });
  } catch (error) {
    res.status(500).json({ message: 'Server error while communicating with NextDNS.' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
