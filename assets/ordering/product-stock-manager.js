const maximumStock = 1000000;

function stockLabel(remaining) {
  if (remaining == null) return 'No limit';
  if (remaining < 0) return `Out of stock · ${-remaining} over stock`;
  return remaining === 0 ? 'Out of stock' : `${remaining} left`;
}

export function mountProductStock(root, {api, products, connected, safeImage, esc}) {
  if (!connected) {
    root.textContent = 'Sign in with a staff account to manage stock.';
    return;
  }

  root.innerHTML = `<section class="panel stock-panel">
    <p class="help-text">Enter the units available after existing reservations. Website and direct orders pull from the same stock. Enter 0 for out of stock or leave the quantity blank for no limit.</p>
    <div class="stock-toolbar">
      <label class="field">Search products<input type="search" data-stock-search autocomplete="off" aria-controls="stock-products"></label>
      <button type="button" class="button button-secondary" data-stock-refresh>Refresh stock</button>
    </div>
    <p class="help-text" role="status" data-stock-status>Loading stock…</p>
    <div class="stock-rows" id="stock-products"></div>
  </section>`;
  const rows = root.querySelector('#stock-products');
  const search = root.querySelector('[data-stock-search]');
  const refresh = root.querySelector('[data-stock-refresh]');
  const status = root.querySelector('[data-stock-status]');
  const levels = new Map();
  let pending = false;

  function filter() {
    const term = search.value.trim().toLowerCase();
    let visible = 0;
    for (const form of rows.querySelectorAll('form')) {
      form.hidden = !form.dataset.productName.includes(term);
      if (!form.hidden) visible++;
    }
    status.textContent = visible ? `${visible} product${visible === 1 ? '' : 's'}` : 'No matching products.';
  }

  function stockForm(product, draft) {
    const saved = levels.get(product.id), remaining = saved?.remaining ?? null;
    const id = `remaining-stock-${product.id}`;
    const photo = safeImage(product.photos?.[0]);
    const value = draft ?? (remaining === null ? '' : String(Math.max(remaining, 0)));
    return `<form class="quantity-product stock-row" data-product="${esc(product.id)}" data-product-name="${esc(product.name.toLowerCase())}">
      <div class="quantity-photo">${photo ? `<img src="${esc(photo)}" alt="" loading="lazy">` : ''}</div>
      <div class="quantity-product-name">
        <label for="${esc(id)}">${esc(product.name)}</label>
        ${product.active ? '' : '<span class="quantity-hidden">Hidden from menu</span>'}
        <span class="stock-state" data-stock-state>${stockLabel(remaining)}</span>
      </div>
      <div class="stock-controls">
        <div class="quantity-input-row">
          <input id="${esc(id)}" name="remaining" type="number" min="0" max="${maximumStock}" step="1"
            inputmode="numeric" placeholder="No limit" value="${esc(value)}" aria-label="Remaining stock for ${esc(product.name)}">
          <button class="button button-quiet" type="button" data-stock-unlimit aria-label="Remove stock limit for ${esc(product.name)}">Set no limit</button>
          <button class="button" type="submit" aria-label="Save stock for ${esc(product.name)}">Save</button>
        </div>
        <small role="status" data-stock-row-status></small>
      </div>
    </form>`;
  }

  function setPending(value) {
    pending = value;
    refresh.disabled = value;
    rows.querySelectorAll('button, input').forEach(control => { control.disabled = value; });
  }

  async function load() {
    if (pending) return;
    const drafts = new Map([...rows.querySelectorAll('form')].filter(form => {
      const input = form.elements.remaining;
      return input.value !== input.defaultValue && input.validity.valid;
    }).map(form => [form.dataset.product, form.elements.remaining.value]));
    setPending(true);
    try {
      const result = await api('get_product_stock');
      if (!root.isConnected) return;
      levels.clear();
      for (const item of result) levels.set(item.product_id, item);
      rows.innerHTML = products.map(product => stockForm(product, drafts.get(product.id))).join('');
      filter();
    } catch (error) {
      if (root.isConnected) status.textContent = error.message || 'Could not load stock. Refresh to try again.';
    } finally { setPending(false); }
  }

  search.oninput = filter;
  refresh.onclick = load;
  rows.addEventListener('click', event => {
    const button = event.target.closest('[data-stock-unlimit]');
    if (!button) return;
    button.form.elements.remaining.value = '';
    button.form.elements.remaining.focus();
  });
  rows.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.target, input = form.elements.remaining;
    if (pending || !form.reportValidity()) return;
    const id = form.dataset.product;
    const message = form.querySelector('[data-stock-row-status]');
    const value = input.value === '' ? null : input.valueAsNumber;
    setPending(true);
    message.textContent = 'Saving…';
    try {
      const saved = await api('save_product_stock', {product_id:id, remaining:value, revision:levels.get(id)?.revision ?? 0});
      if (!root.isConnected) return;
      levels.set(id, saved);
      form.querySelector('[data-stock-state]').textContent = stockLabel(saved.remaining);
      input.defaultValue = input.value;
      message.textContent = 'Saved.';
    } catch (error) {
      message.textContent = error.message || 'Could not save stock.';
    } finally { setPending(false); }
  });
  void load();
}
