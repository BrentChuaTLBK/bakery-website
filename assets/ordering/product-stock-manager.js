const maximumStock = 1000000;
const stockKey = (product, group, choice) => JSON.stringify([product,group??null,choice??null]);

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
    <p class="help-text">Enter the units available after existing reservations. Website and direct orders share product and flavor limits. Enter 0 for out of stock or leave a quantity blank for no limit.</p>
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
    for (const product of rows.querySelectorAll('[data-stock-product]')) {
      product.hidden = !product.dataset.productName.includes(term);
      if (!product.hidden) visible++;
    }
    status.textContent = visible ? `${visible} product${visible === 1 ? '' : 's'}` : 'No matching products.';
  }

  function stockForm(product,drafts,group=null,choice=null) {
    const key = stockKey(product.id,group?.id,choice?.id);
    const saved = levels.get(key), remaining = saved?.remaining ?? null;
    const id = `remaining-stock-${product.id}${choice ? '-'+group.id+'-'+choice.id : ''}`;
    const name = choice ? `${product.name} · ${choice.label}` : product.name;
    const photo = choice ? '' : safeImage(product.photos?.[0]);
    const draft = drafts.get(key);
    const value = draft ?? (remaining === null ? '' : String(Math.max(remaining, 0)));
    const flavor = choice ? `data-group="${esc(group.id)}" data-choice="${esc(choice.id)}"` : '';
    return `<form class="quantity-product ${choice ? 'stock-choice-row' : 'stock-row'}" data-product="${esc(product.id)}" data-stock-key="${esc(key)}" ${flavor}>
      ${choice ? '' : `<div class="quantity-photo">${photo ? `<img src="${esc(photo)}" alt="" loading="lazy">` : ''}</div>`}
      <div class="quantity-product-name">
        <label for="${esc(id)}">${esc(choice?.label??product.name)}</label>
        ${(choice ? choice.active!==false : product.active) ? '' : '<span class="quantity-hidden">Hidden from menu</span>'}
        <span class="stock-state" data-stock-state>${stockLabel(remaining)}</span>
      </div>
      <div class="stock-controls">
        <div class="quantity-input-row">
          <input id="${esc(id)}" name="remaining" type="number" min="0" max="${maximumStock}" step="1"
            inputmode="numeric" placeholder="No limit" value="${esc(value)}" aria-label="Remaining stock for ${esc(name)}">
          <button class="button button-quiet" type="button" data-stock-unlimit aria-label="Remove stock limit for ${esc(name)}">Set no limit</button>
          <button class="button" type="submit" aria-label="Save stock for ${esc(name)}">Save</button>
        </div>
        <small role="status" data-stock-row-status></small>
      </div>
    </form>`;
  }

  function productRow(product,drafts,flavorsEnabled,expanded) {
    const groups = flavorsEnabled ? (product.option_groups||[]).filter(group=>group.choices?.length) : [];
    const options = groups.length ? `<details class="stock-flavors" data-stock-flavors="${esc(product.id)}" ${expanded ? 'open' : ''}>
      <summary>Flavor stock</summary>
      ${groups.map(group=>`<fieldset class="stock-flavor-group">
        <legend>${esc(group.label)}</legend>
        ${group.choices.map(choice=>stockForm(product,drafts,group,choice)).join('')}
      </fieldset>`).join('')}
    </details>` : '';
    return `<div data-stock-product data-product-name="${esc(product.name.toLowerCase())}">
      ${stockForm(product,drafts)}${options}
    </div>`;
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
    }).map(form => [form.dataset.stockKey, form.elements.remaining.value]));
    const expanded = new Set([...rows.querySelectorAll('details[open]')].map(details=>details.dataset.stockFlavors));
    setPending(true);
    try {
      const result = await api('get_product_stock',{include_flavors:true});
      if (!root.isConnected) return;
      const flavorsEnabled = !Array.isArray(result);
      levels.clear();
      for (const item of flavorsEnabled ? [...result.products,...result.flavors] : result) {
        levels.set(stockKey(item.product_id,item.group_id,item.choice_id),item);
      }
      rows.innerHTML = products.map(product=>productRow(product,drafts,flavorsEnabled,expanded.has(product.id))).join('');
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
    const {product:productId,stockKey:key,group,choice} = form.dataset;
    const previous = levels.get(key);
    const message = form.querySelector('[data-stock-row-status]');
    const value = input.value === '' ? null : input.valueAsNumber;
    setPending(true);
    message.textContent = 'Saving…';
    try {
      const payload = {product_id:productId,remaining:value,revision:previous?.revision??0};
      const saved = choice ?
        await api('save_product_flavor_stock',{...payload,group_id:group,choice_id:choice,used:previous?.used??0}) :
        await api('save_product_stock',payload);
      if (!root.isConnected) return;
      levels.set(key, saved);
      form.querySelector('[data-stock-state]').textContent = stockLabel(saved.remaining);
      input.defaultValue = input.value;
      message.textContent = 'Saved.';
    } catch (error) {
      message.textContent = error.message || 'Could not save stock.';
    } finally { setPending(false); }
  });
  void load();
}
