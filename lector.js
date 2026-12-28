// Lee el anuncio de Vinted abierto en Safari y lo prepara para Armario.
(function () {
  const leer = () => {
    const num = (location.pathname.match(/\/items\/(\d+)/) || [])[1];
    if (!/(^|\.)vinted\.[a-z.]+$/.test(location.hostname) || !num) return 'ERROR: Abre primero un anuncio de Vinted.';
    let p = null;
    document.querySelectorAll('script[type="application/ld+json"]').forEach(s => {
      try { const j = JSON.parse(s.textContent); if (j['@type'] === 'Product') p = j; } catch (e) {}
    });
    // La ficha no siempre está, y puede ser de otro anuncio visto antes.
    if (!p || !p.offers || !String(p.offers.url).includes('/items/' + num)) p = { offers: {} };
    const ver = q => { const e = document.querySelector(q); return e ? e.textContent.trim() : ''; };
    const visibles = [...document.querySelectorAll('img[data-testid^="item-photo-"]')].map(x => x.src);
    const primera = visibles[0] || p.image;
    const titulo = p.name || ver('h1') || document.title.replace(/\s*\|\s*Vinted.*$/, '');
    if (!primera || !titulo) return 'ERROR: Espera a que cargue el anuncio y repite.';
    const precio = (ver('[data-testid="item-price"]').match(/[\d.,]+/) || [''])[0].replace(/\.(?=\d{3})/g, '').replace(',', '.');
    const attr = n => { const e = document.querySelector('[itemprop="' + n + '"]'); return e ? e.textContent.trim() : ''; };
    const desc = document.querySelector('[itemprop="description"]');
    const ruta = u => String(u).split('?')[0];
    // Lista completa de fotos, incluidas las ocultas tras «+3».
    let datos = '';
    document.querySelectorAll('script:not([src])').forEach(s => {
      const t = s.textContent;
      if (!t.startsWith('self.__next_f.push(')) return;
      try { const x = JSON.parse(t.slice(t.indexOf('['), t.lastIndexOf(']') + 1))[1]; if (typeof x === 'string') datos += x; } catch (e) {}
    });
    let fotos = [];
    for (let i = datos.indexOf('"photos":['); i >= 0 && !fotos.length; i = datos.indexOf('"photos":[', i + 1)) {
      const ini = i + 9; let n = 0, txt = false, f = ini;
      for (; f < datos.length; f++) {
        const c = datos[f];
        if (txt) { if (c === '\\') f++; else if (c === '"') txt = false; }
        else if (c === '"') txt = true;
        else if (c === '[') n++;
        else if (c === ']' && --n === 0) break;
      }
      try {
        const l = JSON.parse(datos.slice(ini, f + 1)).map(x => x.url).filter(Boolean);
        if (l.some(u => ruta(u) === ruta(primera))) fotos = l;
      } catch (e) {}
    }
    const mas = document.querySelector('[data-testid^="item-photo-"][data-testid$="--label"]');
    const parcial = !fotos.length && !!mas;
    if (!fotos.length) fotos = visibles.length ? visibles : [p.image];
    fotos = [...new Map(fotos.filter(Boolean).map(u => [ruta(u), u])).values()];
    const marca = (p.brand && p.brand.name) || attr('name');
    const item = {
      vinted: num, titulo, descripcion: (desc && desc.innerText.trim()) || p.description || '',
      categoria: [...document.querySelectorAll('[data-testid="breadcrumb"], [class*="breadcrumb"] a')].map(a => a.textContent.trim()).filter((t, i, l) => t && l.indexOf(t) === i && !(marca && t.startsWith(marca + ' '))).join(' › '),
      marca, talla: attr('size_familiar') || attr('size'),
      estado: attr('status'), color: attr('color') || p.color || '', material: attr('material'),
      precio: p.offers.price || precio, subido: attr('upload_date'), fotos: fotos.length, parcial
    };
    return 'ARMARIO1:' + btoa(unescape(encodeURIComponent(JSON.stringify(item)))) + '\n' + fotos.join('\n');
  };
  let r;
  try { r = leer(); } catch (e) { r = 'ERROR: No he podido leer este anuncio (' + e.message + ').'; }
  completion(r);
})();
