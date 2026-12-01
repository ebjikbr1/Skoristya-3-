(() => {
  const base = new URL('./', document.currentScript.src);
  const normalized = value => String(value || '').toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/[^а-яa-z0-9]/g, '');
  let manifestPromise;

  async function dataFor(station) {
    manifestPromise ||= fetch(new URL('manifest.json', base)).then(response => {
      if (!response.ok) throw new Error('Не удалось загрузить ведомость');
      return response.json();
    }).catch(error => { manifestPromise = null; throw error; });
    const manifest = await manifestPromise;
    const entry = Object.entries(manifest).find(([name]) => normalized(name) === normalized(station))?.[1];
    if (!entry) return null;
    const response = await fetch(new URL(entry.data, base));
    if (!response.ok) throw new Error('Не удалось загрузить таблицу станции');
    return response.json();
  }

  async function toggle(panel, station, button) {
    if (!panel.hidden) {
      panel.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      panel.closest('.modal')?.classList.remove('station-sheet-wide');
      return;
    }
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    panel.closest('.modal')?.classList.add('station-sheet-wide');
    panel.textContent = 'Загрузка ведомости…';
    try {
      const data = await dataFor(station);
      panel.replaceChildren();
      if (!data) {
        panel.textContent = 'В переданном документе нет ведомости для этой станции.';
        return;
      }
      for (const page of data.pages) {
        const section = document.createElement('section');
        section.className = 'station-sheet-page';
        const heading = document.createElement('h4');
        heading.textContent = `Страница ${page.page}`;
        section.append(heading);
        for (const rows of page.sections) {
          const scroll = document.createElement('div');
          const table = document.createElement('table');
          const thead = document.createElement('thead');
          const tbody = document.createElement('tbody');
          const tr = document.createElement('tr');
          scroll.className = 'station-sheet-scroll';
          table.className = 'station-sheet-table';
          table.setAttribute('aria-label', `Ведомость путей станции ${station}, страница ${page.page}`);
          for (const label of data.headers) {
            const th = document.createElement('th');
            th.scope = 'col';
            th.textContent = label;
            tr.append(th);
          }
          thead.append(tr);
          for (const row of rows) {
            const item = document.createElement('tr');
            if (row.note) {
              const td = document.createElement('td');
              td.colSpan = 9;
              td.textContent = row.note;
              item.className = 'station-sheet-note';
              item.append(td);
            } else {
              for (const value of row.cells) {
                const td = document.createElement('td');
                td.textContent = value;
                item.append(td);
              }
            }
            tbody.append(item);
          }
          table.append(thead, tbody);
          scroll.append(table);
          section.append(scroll);
        }
        panel.append(section);
      }
    } catch (error) {
      panel.textContent = `${error.message}. Повторите при наличии сети.`;
    }
  }

  function append(group, station) {
    const button = document.createElement('button');
    const panel = document.createElement('div');
    button.type = 'button';
    button.className = 'station-sheet-button';
    button.textContent = 'Ведомость';
    button.setAttribute('aria-expanded', 'false');
    panel.className = 'station-sheet-panel';
    panel.hidden = true;
    button.addEventListener('click', () => toggle(panel, station, button));
    group.append(button, panel);
  }

  window.stationSheets = { append, toggle };
})();
