/* =============================================================================
 * MarketMesh · owner.js
 * The shared state layer between the two halves of the platform.
 *
 * The catalogue in data.js is the seed. Everything a business owner actually
 * DOES — refreshing today's photo, changing a price, marking sold out, opening
 * or closing for the day, accepting an order — is stored here as an override on
 * top of that seed, and the shopper's pages read the result. So a merchant
 * uploading a photo in the console changes what a shopper sees, which is the
 * whole premise of the product.
 *
 * A production build replaces this file with API calls. Nothing else changes:
 * every page already reads through these accessors.
 * ========================================================================== */
(function (global) {
  'use strict';

  var MM = global.MM;
  var D = MM.data;
  var KEY_OVR = 'ownerOverrides';
  var KEY_ORD = 'orders';
  var KEY_SESSION = 'ownerSession';

  var overrides = MM.storage.get(KEY_OVR, {});
  var subs = [];

  function save() {
    MM.storage.set(KEY_OVR, overrides);
    subs.forEach(function (fn) { try { fn(); } catch (e) {} });
  }
  function forStall(id) {
    return overrides[id] || (overrides[id] = { products: {}, detections: {} });
  }

  /* ------------------------------------------------------------- freshness */
  /* The capture time is set here, by the receiving code, and never by a form
   * the merchant can type into. That is the freshness contract. */
  function setPhoto(storeId, dataUrl, kind) {
    var o = forStall(storeId);
    o.photo = dataUrl;
    o.photoKind = kind || 'photo';        // 'photo' | 'video'
    o.capturedAt = Date.now();
    save();
    return o.capturedAt;
  }

  /* Minutes since this stall's newest media, merchant upload or seed data. */
  function photoAgeMin(store) {
    var o = overrides[store.id];
    if (o && o.capturedAt) return Math.max(0, (Date.now() - o.capturedAt) / 60000);
    return store.photoAgeMin;
  }

  /* ------------------------------------------------------------------ open */
  function isOpen(store) {
    var o = overrides[store.id];
    if (o && typeof o.open === 'boolean') return o.open;
    return true;                          // seed stalls trade by default
  }

  /* -------------------------------------------------------------- products */
  function productView(product) {
    var o = overrides[product.storeId];
    var patch = o && o.products[product.id];
    if (!patch) return product;
    var out = Object.create(product);      // cheap copy that keeps the prototype
    if (patch.price != null) { out.price = patch.price; out.priceSource = 'merchant'; }
    if (patch.stock) out.stock = patch.stock;
    return out;
  }

  /* ------------------------------------------------------------ detections */
  /* review: 'accepted' | 'rejected' | undefined (pending) */
  function detectionState(storeId, productId) {
    var o = overrides[storeId];
    return (o && o.detections[productId]) || null;
  }

  /* ------------------------------------------------------------------ orders */
  function orders() { return MM.storage.get(KEY_ORD, []); }

  function canOrder(product) {
    return !!product && !!D.storeById[product.storeId] &&
      isOpen(D.storeById[product.storeId]) && productView(product).stock !== 'soldout';
  }

  function placeOrder(items, fulfilment, totals) {
    if (!items.length || items.some(function (item) {
      return !canOrder(item.product) || !Number.isInteger(item.qty) || item.qty < 1 || item.qty > 99;
    })) throw new Error('품절 또는 휴무 상품을 장바구니에서 삭제해주세요. / Remove unavailable items.');
    items = items.map(function (item) {
      return { product: productView(item.product), qty: item.qty };
    });
    var all = orders();
    var byStall = {};
    items.forEach(function (it) {
      (byStall[it.product.storeId] = byStall[it.product.storeId] || []).push({
        uid: it.product.uid, qty: it.qty, price: it.product.price,
        weightVariable: !!it.product.weightVariable
      });
    });
    var order = {
      id: 'MM' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      placedAt: Date.now(),
      fulfilment: fulfilment,
      totals: totals,
      stalls: Object.keys(byStall).map(function (sid) {
        return {
          storeId: sid,
          items: byStall[sid],
          state: 'pending',               // pending → accepted → ready → done | declined
          amountAuthorised: byStall[sid].reduce(function (n, i) { return n + i.price * i.qty; }, 0),
          amountCaptured: null,
          declineReason: null,
          updatedAt: Date.now()
        };
      })
    };
    all.unshift(order);
    MM.storage.set(KEY_ORD, all.slice(0, 40));
    subs.forEach(function (fn) { try { fn(); } catch (e) {} });
    return order;
  }

  function updateStallOrder(orderId, storeId, patch) {
    var all = orders();
    all.forEach(function (o) {
      if (o.id !== orderId) return;
      o.stalls.forEach(function (s) {
        if (s.storeId !== storeId) return;
        Object.keys(patch).forEach(function (k) { s[k] = patch[k]; });
        s.updatedAt = Date.now();
      });
    });
    MM.storage.set(KEY_ORD, all);
    subs.forEach(function (fn) { try { fn(); } catch (e) {} });
  }

  function ordersForStall(storeId) {
    var out = [];
    orders().forEach(function (o) {
      o.stalls.forEach(function (s) {
        if (s.storeId === storeId) out.push({ order: o, stall: s });
      });
    });
    return out;
  }

  MM.owner = {
    /* session: which stall the logged-in owner runs */
    stallId: function () { return MM.storage.get(KEY_SESSION, 'gajwa-sinseon'); },
    setStall: function (id) { MM.storage.set(KEY_SESSION, id); },

    get: function (id) { return overrides[id] || null; },
    setPhoto: setPhoto,
    photoAgeMin: photoAgeMin,
    photoSrc: function (store) {
      var o = overrides[store.id];
      return (o && o.photo) || null;
    },
    photoKind: function (store) {
      var o = overrides[store.id];
      return (o && o.photoKind) || null;
    },
    isOpen: isOpen,
    setOpen: function (id, open) { forStall(id).open = !!open; save(); },

    productView: productView,
    canOrder: canOrder,
    setPrice: function (storeId, productId, price) {
      if (!Number.isSafeInteger(price) || price <= 0) throw new Error('가격은 0보다 큰 정수여야 합니다.');
      var p = forStall(storeId).products;
      (p[productId] = p[productId] || {}).price = price;
      save();
    },
    setStock: function (storeId, productId, stock) {
      var p = forStall(storeId).products;
      (p[productId] = p[productId] || {}).stock = stock;
      save();
    },

    detectionState: detectionState,
    reviewDetection: function (storeId, productId, verdict) {
      forStall(storeId).detections[productId] = verdict;
      save();
    },

    orders: orders,
    placeOrder: placeOrder,
    updateStallOrder: updateStallOrder,
    ordersForStall: ordersForStall,
    pendingCount: function (storeId) {
      return ordersForStall(storeId).filter(function (r) { return r.stall.state === 'pending'; }).length;
    },

    reset: function (id) { delete overrides[id]; save(); },
    onChange: function (fn) { subs.push(fn); }
  };

  /* Keep two open tabs in step: the merchant console and the shopper page. */
  global.addEventListener('storage', function (e) {
    if (!e.key) return;
    if (e.key.indexOf(KEY_OVR) !== -1 || e.key.indexOf(KEY_ORD) !== -1) {
      overrides = MM.storage.get(KEY_OVR, {});
      subs.forEach(function (fn) { try { fn(); } catch (e2) {} });
    }
  });
})(window);
