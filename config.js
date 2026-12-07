// Paste your values between the straight quotes, then save as plain text.
// Keep this file next to index.html when you deploy.
window.PLAN_CONFIG = {
  url: "https://cshnhmuxnafaeysuuzas.supabase.co",
  key: "sb_publishable_8bWarslneXodGjhJsEJmSA_BF5WjAVd",

  // AMAP Platform (Maps JavaScript API) key and its security code
  amapKey: "f07d54a6e64f4917c74415c10337d48e",
  amapSecurity: "0488dc62d66402605484705c5637e24d",

  // Which AMAP platform your key belongs to:
  //   "sg" = global platform, Singapore (sg-webapi.opnavi.com)  <- default
  //   "de" = global platform, Germany   (de-webapi.opnavi.com)
  //   "cn" = China platform             (webapi.amap.com)
  amapRegion: "sg",

  // Set to true only after AMAP has enabled overseas map permission for your key.
  // true  = Auto mode uses Amap for places anywhere in the world.
  // false = Auto mode uses Amap only when every place is inside China.
  amapOverseas: true,

  // Optional: AMAP "Web Service API" key (a different key from the one above).
  // Turns on Amap as a second source for location search.
  // Leave as "" to keep using OpenStreetMap search only.
  amapWebKey: "d075d8d0844a88c310b7a53e18673bbb",

  // Coordinate system of Amap search results: "wgs84" (default, as the global
  // platform documents) or "gcj02" (if pins from Amap search land a few hundred
  // metres off inside China, switch this to "gcj02").
  amapCoords: "wgs84"
};
