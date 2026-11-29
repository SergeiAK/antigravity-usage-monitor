import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFullSettings } from '../backend/config.mjs';
import {
  buildExportableSettingsJson,
  parseImportedSettingsJson,
} from '../src/core/settingsBackup.js';
import { createMockDom } from './mock-dom.mjs';

test('showQuotaPaceMarker defaults to false, normalizes boolean inputs, and round-trips through backup', () => {
  const def = normalizeFullSettings({});
  assert.equal(def.showQuotaPaceMarker, false);

  const invalid = normalizeFullSettings({ showQuotaPaceMarker: 'yes' });
  assert.equal(invalid.showQuotaPaceMarker, false);

  const enabled = normalizeFullSettings({ showQuotaPaceMarker: true });
  assert.equal(enabled.showQuotaPaceMarker, true);

  const exported = buildExportableSettingsJson(enabled);
  const parsed = parseImportedSettingsJson(exported);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.patch.showQuotaPaceMarker, true);
});

test('QuotaPoolsWidget renders even-pace marker in remaining and used modes, handles edge cases, and localizes across all 9 locales', async () => {
  const { document } = createMockDom();
  const origDocument = globalThis.document;
  const origWindow = globalThis.window;
  globalThis.document = document;
  globalThis.window = {
    innerWidth: 960,
    innerHeight: 720,
    addEventListener() {},
    removeEventListener() {},
    location: { origin: 'http://127.0.0.1:0', href: 'http://127.0.0.1:0/' },
  };

  try {
    const [
      { setI18nLanguage },
      { QuotaPoolsWidget, buildQuotaPoolItems, createPoolQuotaRow, syncPoolQuotaRow },
    ] = await Promise.all([
      import('../src/i18n/index.js'),
      import('../src/components/widgets/QuotaPoolsWidget.js'),
    ]);

    const widget = QuotaPoolsWidget();
    const now = Date.now();
    const basePools = [
      {
        poolKey: 'Gemini',
        poolLabel: 'Gemini',
        family: 'Gemini',
        usedPct: 51.0,
        remainingPct: 49.0,
        reservedPct: 0,
        resetTime: new Date(now + 2.5 * 3600 * 1000).toISOString(),
        weeklyUsedPct: 25.0,
        weeklyRemainingPct: 75.0,
        weeklyReservedPct: 0,
        weeklyResetTime: new Date(now + 3.5 * 24 * 3600 * 1000).toISOString(),
      },
    ];
    const baseData = {
      account: { tierName: 'Google AI Pro', planName: 'Pro' },
      quotas: { pools: basePools, weekly: { isOfficial: true } },
    };

    // Default OFF: pace markers and pace legend remain hidden
    setI18nLanguage('en-US');
    widget.refs.update({
      data: {
        ...baseData,
        settings: {
          experimentalQuotaReservation: false,
          quotaDisplayMode: 'remaining',
          showQuotaPaceMarker: false,
        },
      },
      minuteTick: 1,
    });
    const markers = widget.el.querySelectorAll('.progress-pace-marker');
    assert.equal(markers.length, 2);
    assert.equal(markers[0].hidden, true);
    assert.equal(markers[1].hidden, true);
    const legendEl = widget.el.querySelector('.quota-reserve-legend');
    assert.equal(legendEl.hidden, true);

    // Enabled ON in remaining mode + reservation OFF: markers visible around 50% and legend shows Even pace
    widget.refs.update({
      data: {
        ...baseData,
        settings: {
          experimentalQuotaReservation: false,
          quotaDisplayMode: 'remaining',
          showQuotaPaceMarker: true,
        },
      },
      minuteTick: 2,
    });
    assert.equal(markers[0].hidden, false);
    assert.equal(markers[1].hidden, false);
    const pace5hVal = parseFloat(markers[0].style.getPropertyValue('--pace-x'));
    const paceWkVal = parseFloat(markers[1].style.getPropertyValue('--pace-x'));
    assert.ok(pace5hVal >= 49.5 && pace5hVal <= 50.5, `5h pace expected ~50%, got ${pace5hVal}`);
    assert.ok(paceWkVal >= 49.5 && paceWkVal <= 50.5, `weekly pace expected ~50%, got ${paceWkVal}`);
    assert.match(markers[0].getAttribute('title') || '', /^Even pace:/);
    assert.equal(legendEl.hidden, false);
    assert.match(legendEl.textContent, /Even pace/);

    // Used mode with non-midpoint reset (1h left of 5h -> 20% left / 80% used)
    widget.refs.update({
      data: {
        account: { tierName: 'Google AI Pro', planName: 'Pro' },
        quotas: {
          pools: [
            {
              poolKey: 'Gemini',
              poolLabel: 'Gemini',
              family: 'Gemini',
              usedPct: 40.0,
              remainingPct: 60.0,
              resetTime: new Date(Date.now() + 1 * 3600 * 1000).toISOString(),
              weeklyUsedPct: 10.0,
              weeklyRemainingPct: 90.0,
              weeklyResetTime: new Date(Date.now() - 60_000).toISOString(),
            },
          ],
          weekly: { isOfficial: true },
        },
        settings: {
          experimentalQuotaReservation: true,
          quotaDisplayMode: 'used',
          showQuotaPaceMarker: true,
        },
      },
      minuteTick: 3,
    });
    assert.equal(markers[0].hidden, false);
    const usedPace5h = parseFloat(markers[0].style.getPropertyValue('--pace-x'));
    assert.ok(usedPace5h >= 79.5 && usedPace5h <= 80.5, `5h used pace expected ~80%, got ${usedPace5h}`);
    assert.equal(markers[1].hidden, true, 'expired resetTime hides pace marker');

    // Windows longer than 5h / 7d (beyond tolerance) hide both markers and pace legend
    setI18nLanguage('en-US');
    widget.refs.update({
      data: {
        account: { tierName: 'Google AI Pro', planName: 'Pro' },
        quotas: {
          pools: [
            {
              poolKey: 'Gemini',
              poolLabel: 'Gemini',
              family: 'Gemini',
              usedPct: 10.0,
              remainingPct: 90.0,
              resetTime: new Date(Date.now() + 6 * 3600 * 1000).toISOString(),
              weeklyUsedPct: 5.0,
              weeklyRemainingPct: 95.0,
              weeklyResetTime: new Date(Date.now() + 10 * 24 * 3600 * 1000).toISOString(),
            },
          ],
          weekly: { isOfficial: true },
        },
        settings: {
          experimentalQuotaReservation: false,
          quotaDisplayMode: 'remaining',
          showQuotaPaceMarker: true,
        },
      },
      minuteTick: 4,
    });
    assert.equal(markers[0].hidden, true, '5h marker hidden when reset exceeds 5h window');
    assert.equal(markers[1].hidden, true, 'weekly marker hidden when reset exceeds 7d window');
    assert.equal(legendEl.hidden, true, 'pace legend hidden when all markers exceed window');

    // Small clock-skew tolerance (e.g. +60s over 5h) still renders clamped to window boundary
    widget.refs.update({
      data: {
        account: { tierName: 'Google AI Pro', planName: 'Pro' },
        quotas: {
          pools: [
            {
              poolKey: 'Gemini',
              poolLabel: 'Gemini',
              family: 'Gemini',
              usedPct: 0.0,
              remainingPct: 100.0,
              resetTime: new Date(Date.now() + 5 * 3600 * 1000 + 60_000).toISOString(),
            },
          ],
          weekly: { isOfficial: true },
        },
        settings: {
          experimentalQuotaReservation: false,
          quotaDisplayMode: 'remaining',
          showQuotaPaceMarker: true,
        },
      },
      minuteTick: 5,
    });
    assert.equal(markers[0].hidden, false, 'small skew within tolerance keeps pace marker visible');
    assert.equal(markers[0].style.getPropertyValue('--pace-x'), '100%');
    assert.equal(legendEl.hidden, false);

    // Legend hasAnyPace stays synced with row rendering for missing weeklyRemainingPct and useCustomWeekly
    widget.refs.update({
      data: {
        account: { tierName: 'Google AI Pro', planName: 'Pro' },
        quotas: {
          activePool: { poolKey: 'Gemini', family: 'Gemini' },
          pools: [
            {
              poolKey: 'Gemini',
              poolLabel: 'Gemini',
              family: 'Gemini',
              weeklyUsedPct: 20.0,
              weeklyRemainingPct: null,
              weeklyResetTime: new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString(),
            },
          ],
          weekly: {
            isOfficial: false,
            usedPct: 30.0,
            remainingPct: null,
            resetTime: new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString(),
          },
        },
        settings: {
          experimentalQuotaReservation: false,
          quotaDisplayMode: 'used',
          showQuotaPaceMarker: true,
        },
      },
      minuteTick: 6,
    });
    assert.equal(markers[1].hidden, true, 'missing weeklyRemainingPct hides weekly marker');
    assert.equal(legendEl.hidden, true, 'pace legend stays hidden when weeklyRemainingPct is null');

    widget.refs.update({
      data: {
        account: { tierName: 'Google AI Pro', planName: 'Pro' },
        quotas: {
          activePool: { poolKey: 'Gemini', family: 'Gemini' },
          pools: [
            {
              poolKey: 'Gemini',
              poolLabel: 'Gemini',
              family: 'Gemini',
              weeklyUsedPct: 20.0,
              weeklyRemainingPct: 80.0,
              weeklyResetTime: new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString(),
            },
          ],
          weekly: {
            isOfficial: false,
            usedPct: 30.0,
            remainingPct: 70.0,
            resetTime: new Date(Date.now() + 10 * 24 * 3600 * 1000).toISOString(),
          },
        },
        settings: {
          experimentalQuotaReservation: false,
          quotaDisplayMode: 'used',
          showQuotaPaceMarker: true,
        },
      },
      minuteTick: 7,
    });
    assert.equal(markers[1].hidden, true, 'useCustomWeekly uses fallbackWeekly resetTime when rendering');
    assert.equal(legendEl.hidden, true, 'hasAnyPace respects useCustomWeekly fallbackWeekly resetTime');

    widget.refs.update({
      data: {
        account: { tierName: 'Google AI Pro', planName: 'Pro' },
        quotas: {
          activePool: { poolKey: 'Gemini', family: 'Gemini' },
          pools: [
            {
              poolKey: 'Gemini',
              poolLabel: 'Gemini',
              family: 'Gemini',
            },
          ],
          weekly: {
            isOfficial: false,
            usedPct: 30.0,
            remainingPct: 70.0,
            resetTime: new Date(Date.now() + 3.5 * 24 * 3600 * 1000).toISOString(),
          },
        },
        settings: {
          experimentalQuotaReservation: false,
          quotaDisplayMode: 'used',
          showQuotaPaceMarker: true,
        },
      },
      minuteTick: 8,
    });
    assert.equal(markers[1].hidden, false, 'useCustomWeekly valid fallbackWeekly renders pace marker');
    assert.equal(legendEl.hidden, false, 'hasAnyPace shows legend for valid useCustomWeekly fallbackWeekly');

    // isPending hides pace markers even when showPaceMarker is true and resetTime is valid
    const pendingItem = buildQuotaPoolItems(baseData.quotas, 9, {
      isPending: true,
      showPaceMarker: true,
    })[0];
    const pendingRow = createPoolQuotaRow();
    syncPoolQuotaRow(pendingRow.refs, pendingItem, 0, pendingRow.el);
    assert.equal(pendingRow.refs.pace5h.hidden, true, 'isPending hides 5h pace marker');
    assert.equal(pendingRow.refs.paceWk.hidden, true, 'isPending hides weekly pace marker');

    // All 9 locales render localized legend text and tooltip
    const localeChecks = [
      ['zh-CN', /匀速参考/, /^匀速参考：/],
      ['zh-TW', /均速參考/, /^均速參考：/],
      ['en-US', /Even pace/, /^Even pace:/],
      ['ja-JP', /均等ペース/, /^均等ペース：/],
      ['ko-KR', /균등 기준/, /^균등 사용 기준:/],
      ['de-DE', /Gleichmäßig/, /^Gleichmäßiges Tempo:/],
      ['fr-FR', /Rythme régulier/, /^Rythme régulier :/],
      ['vi-VN', /Nhịp đều/, /^Nhịp đều:/],
      ['ru-RU', /Равномерно/, /^Равномерный темп:/],
    ];
    for (let i = 0; i < localeChecks.length; i += 1) {
      const [locale, legendRe, tipRe] = localeChecks[i];
      setI18nLanguage(locale);
      widget.refs.update({
        data: {
          ...baseData,
          settings: {
            experimentalQuotaReservation: true,
            quotaDisplayMode: 'remaining',
            showQuotaPaceMarker: true,
          },
        },
        minuteTick: 10 + i,
      });
      assert.match(legendEl.textContent, legendRe, `${locale} pace legend`);
      assert.match(markers[0].getAttribute('title') || '', tipRe, `${locale} pace tooltip`);
    }

    widget.destroy();
  } finally {
    globalThis.document = origDocument;
    globalThis.window = origWindow;
  }
});

test('SettingsStructureTab showQuotaPaceMarker toggle updates Overview and Hover previews and resets cleanly', async () => {
  const { document } = createMockDom();
  const origDocument = globalThis.document;
  const origWindow = globalThis.window;
  const origFetch = globalThis.fetch;
  const savedPatches = [];

  globalThis.document = document;
  globalThis.window = {
    innerWidth: 960,
    innerHeight: 720,
    location: { origin: 'http://127.0.0.1:41234', href: 'http://127.0.0.1:41234/' },
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes('/api/settings') && init.method === 'POST') {
      const patch = JSON.parse(init.body || '{}');
      savedPatches.push(patch);
      return { ok: true, json: async () => ({ ...patch }) };
    }
    return { ok: true, json: async () => ({}) };
  };

  let tab = null;
  try {
    const [{ setI18nLanguage }, { uiStore }, { SettingsStructureTab }] = await Promise.all([
      import('../src/i18n/index.js'),
      import('../src/store/uiStore.js'),
      import('../src/views/settings/SettingsStructureTab.js'),
    ]);
    setI18nLanguage('en-US');
    uiStore.setState({
      activeView: 'settings',
      settingsSubTab: 'structure',
      settingsStructureTab: 'overview',
    });

    tab = SettingsStructureTab({ onLayoutChange: () => {} });
    tab.refs.renderSettings({ showQuotaPaceMarker: false });

    const ovBefore = tab.refs.overviewSection.el.querySelectorAll('.progress-pace-marker');
    assert.ok(ovBefore.length > 0 && ovBefore.every((m) => m.hidden === true));

    const paceBtns = tab.refs.quotaPaceMarkerToggle.el.querySelectorAll('.seg-btn');
    assert.deepEqual(
      paceBtns.map((b) => b.textContent),
      ['Show', 'Hide']
    );
    paceBtns[0].dispatchEvent({ type: 'click', stopPropagation() {} });
    await new Promise((r) => setTimeout(r, 15));
    assert.deepEqual(savedPatches[0], { showQuotaPaceMarker: true });

    const ovAfter = tab.refs.overviewSection.el.querySelectorAll('.progress-pace-marker');
    assert.ok(ovAfter.length > 0 && ovAfter.some((m) => m.hidden === false));

    uiStore.setState({ settingsStructureTab: 'hover' });
    await new Promise((r) => setTimeout(r, 15));
    const hoverAfter = tab.refs.hoverSection.el.querySelectorAll('.progress-pace-marker');
    assert.ok(hoverAfter.length > 0 && hoverAfter.some((m) => m.hidden === false));

    uiStore.setState({ settingsStructureTab: 'overview' });
    await new Promise((r) => setTimeout(r, 15));
    tab.refs.overviewSection.el
      .querySelector('.btn-ghost-sm')
      .dispatchEvent({ type: 'click', stopPropagation() {} });
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(savedPatches[1]?.showQuotaPaceMarker, false);
    const ovReset = tab.refs.overviewSection.el.querySelectorAll('.progress-pace-marker');
    assert.ok(ovReset.length > 0 && ovReset.every((m) => m.hidden === true));
  } finally {
    tab?.destroy?.();
    globalThis.document = origDocument;
    globalThis.window = origWindow;
    globalThis.fetch = origFetch;
  }
});
