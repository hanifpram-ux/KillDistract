// Runs inside YouTube's own page. Its video ads come from the same servers as
// the videos, so no request can be stopped; instead, the list of ads is taken
// out of what the player is told to show.

(() => {
  const ADS = ["adPlacements", "adSlots", "playerAds", "adBreakHeartbeatParams"];

  function withoutAds(data) {
    for (const part of Array.isArray(data) ? data : [data]) {
      for (const response of [part, part?.playerResponse]) {
        if (response && typeof response === "object") for (const key of ADS) delete response[key];
      }
    }
    return data;
  }

  const parse = JSON.parse;
  JSON.parse = function (...args) {
    return withoutAds(parse.apply(this, args));
  };
  const json = Response.prototype.json;
  Response.prototype.json = function () {
    return json.call(this).then(withoutAds);
  };

  // The first video's details are written into the page itself.
  let first;
  Object.defineProperty(window, "ytInitialPlayerResponse", {
    configurable: true,
    get: () => first,
    set: (data) => {
      first = withoutAds(data);
    },
  });
})();
