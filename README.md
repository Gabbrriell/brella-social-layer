# Social layer for Brella (concept)

Brella's help center sends organizers to Walls.io when they want a social feed at their event. This is what it could look like as a Brella feature instead, built on the Juicer API.

- **Wall:** posts with the event hashtag, network filters, moderation, venue screen mode
- **Schedule:** event posts lined up ahead of time (simulated, shows the real API request)
- **Sponsor report:** who got talked about, by network and day, ready to print
- **Why Brella:** the business case, with a break-even calculator

The wall shows real public posts about #CES2027, pulled through the Juicer API and saved. CES is only an example event and isn't connected to this project.

## Pull posts for another event

1. Get a free Sandbox key at [juicer.io/api](https://www.juicer.io/api)
2. Copy `.env.example` to `.env` and paste the key in
3. Run:

```
py sync.py account
py sync.py platforms
py sync.py pull "#CES2027" --platforms Instagram,TikTok --event "CES 2027" --track "Samsung,LG,NVIDIA"
```

`pull` shows the credit cost and asks before spending. Posts are saved locally, so reloading the page costs nothing. Use `py sync.py list` and `py sync.py hide 3 7` to clean up the wall.

The key stays on your machine. The published page only contains saved posts.

Not affiliated with Brella or Juicer. Built with Claude.
