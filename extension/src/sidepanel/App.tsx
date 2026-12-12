import { useEffect, useState } from 'react';
import type { Settings } from '../shared/schemas';
import { Header } from './components/Header';
import { SettingsView } from './components/Settings';
import { Tabs, type TabItem } from './components/ui/tabs';
import { loadSettings, onSettingsChanged } from './lib/settings';
import { useBackendStatus } from './lib/useBackendStatus';
import { RecordView } from './views/Record';
import { MapView } from './views/Map';
import { TestsView } from './views/Tests';
import { AgentView } from './views/Agent';

type TabId = 'record' | 'map' | 'tests' | 'agent';

const TABS: readonly TabItem<TabId>[] = [
  { id: 'record', label: 'Record' },
  { id: 'map', label: 'Map' },
  { id: 'tests', label: 'Tests' },
  { id: 'agent', label: 'Agent' },
];

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [tab, setTab] = useState<TabId>('record');
  const [inSettings, setInSettings] = useState(false);
  const { state: backend, refresh } = useBackendStatus(settings);

  useEffect(() => {
    void loadSettings().then((s) => {
      setSettings(s);
      if (!s.token) setInSettings(true); // first run: ask for the token
    });
    return onSettingsChanged(setSettings);
  }, []);

  return (
    <div className="flex h-full flex-col">
      <Header backend={backend} inSettings={inSettings} onToggleSettings={() => setInSettings((v) => !v)} />
      {inSettings && settings ? (
        <main className="flex-1 overflow-y-auto">
          <SettingsView settings={settings} backend={backend} onSaved={setSettings} onTest={refresh} />
        </main>
      ) : (
        <>
          <Tabs items={TABS} value={tab} onChange={setTab} label="ParityWright sections" />
          <main id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className="flex flex-1 flex-col gap-2 overflow-y-auto p-3.5">
            {tab === 'record' && <RecordView />}
            {tab === 'map' && <MapView settings={settings} />}
            {tab === 'tests' && <TestsView settings={settings} backend={backend} />}
            {tab === 'agent' && <AgentView settings={settings} backend={backend} />}
          </main>
        </>
      )}
      <footer className="flex items-center gap-2 border-t border-line bg-card px-3.5 py-2.5 text-[11px] text-muted">
        <span className="flex-1">v0.1.0</span>
        <span className="font-mono">{settings?.backendUrl.replace('http://', '') ?? ''}</span>
      </footer>
    </div>
  );
}
