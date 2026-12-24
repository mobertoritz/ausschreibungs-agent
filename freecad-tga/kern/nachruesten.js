// Was der JavaScript-Maschine in Qt fehlt. Läuft vor dem Rechenkern.
(function () {
  var neu = function (o, n, f) { if (!o[n]) Object.defineProperty(o, n, { value: f, writable: true, configurable: true, enumerable: false }); };
  neu(Array.prototype, "flat", function (t) { t = t === undefined ? 1 : t; var a = []; this.forEach(function (x) { if (Array.isArray(x) && t > 0) x.flat(t - 1).forEach(function (y) { a.push(y); }); else a.push(x); }); return a; });
  neu(Array.prototype, "flatMap", function (f, d) { return this.map(f, d).flat(); });
  neu(Array.prototype, "at", function (i) { return this[i < 0 ? this.length + i : i]; });
  neu(Object, "hasOwn", function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); });
  neu(Object, "fromEntries", function (l) { var o = {}; Array.from(l).forEach(function (x) { o[x[0]] = x[1]; }); return o; });
  neu(Object, "values", function (o) { return Object.keys(o).map(function (k) { return o[k]; }); });
  neu(Object, "entries", function (o) { return Object.keys(o).map(function (k) { return [k, o[k]]; }); });
  neu(String.prototype, "replaceAll", function (a, b) { return a instanceof RegExp ? this.replace(a, b) : this.split(a).join(typeof b === "function" ? b(a) : b); });
  neu(String.prototype, "trimEnd", function () { return this.replace(/\s+$/, ""); });
  neu(String.prototype, "trimStart", function () { return this.replace(/^\s+/, ""); });
  // Die Ländereinstellung wird ignoriert: deutsches Komma und Tausenderpunkt nachbilden
  Number.prototype.toLocaleString = function (l, o) {
    o = o || {};
    var m = o.minimumFractionDigits || 0, a = o.maximumFractionDigits == null ? Math.max(3, m) : o.maximumFractionDigits;
    var t = Math.abs(this).toFixed(a).split("."), n = t[1] || "";
    while (n.length > m && n.charAt(n.length - 1) === "0") n = n.slice(0, -1);
    var leer = Number(t[0]) === 0 && !Number(n);
    return (this < 0 && !leer ? "-" : "") + t[0].replace(/\B(?=(\d{3})+$)/g, ".") + (n ? "," + n : "");
  };
})();
