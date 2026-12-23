import React, { useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { Layout } from './components/Layout';
import { CloudSyncControl } from './components/CloudSyncControl';
import { AiScenarioModal } from './components/AiScenarioModal';
import { LifeDecisionView } from './views/LifeDecisionView';
import { SavedDecisionsView } from './views/SavedDecisionsView';
import { WorkspaceView } from './views/WorkspaceView';
import { MatrixStudioView } from './views/MatrixStudioView';
import { KuhnTreeView } from './views/KuhnTreeView';
import { AdvancedModelsView } from './views/AdvancedModelsView';
import { SolverInspectorView } from './views/SolverInspectorView';
import { AbmLabView } from './views/AbmLabView';
import { DecisionSynthesizerView } from './views/DecisionSynthesizerView';
import { ScriptLabView } from './views/ScriptLabView';
import { computeRouter, type PyodideBootState } from './lib/computeRouter';
import { getSyncStatus, subscribeSyncStatus, syncWorkspaceWithCloud, type SyncStatus } from './lib/supabaseSync';

export function App() {
  const [pyStatus, setPyStatus] = useState<PyodideBootState>(computeRouter.getPyodideBootState());
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(getSyncStatus());
  const [showAiModal, setShowAiModal] = useState(false);

  useEffect(() => {
    const unsubPy = computeRouter.subscribePyodideBoot(setPyStatus);
    const unsubSync = subscribeSyncStatus(setSyncStatus);
    void syncWorkspaceWithCloud();
    return () => {
      unsubPy();
      unsubSync();
    };
  }, []);

  return (
    <HashRouter>
      <Layout
        pyodideStatus={pyStatus}
        syncBadge={{ mode: syncStatus.mode, label: syncStatus.label }}
        extraHeaderAction={<CloudSyncControl status={syncStatus} />}
      >
        <Routes>
          {/* Default Personal Uzbek Decision Assistant */}
          <Route path="/" element={<LifeDecisionView />} />
          <Route path="/my-decisions" element={<SavedDecisionsView />} />

          {/* Pro Laboratoriya (all 8 Phase 1-4 technical views preserved) */}
          <Route
            path="/pro"
            element={
              <WorkspaceView
                extraToolbar={
                  <button
                    id="btn-ai-scenario"
                    onClick={() => setShowAiModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-800 hover:bg-blue-100"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    AI Scenario Builder
                  </button>
                }
              />
            }
          />
          <Route path="/model/:id/matrix" element={<MatrixStudioView />} />
          <Route path="/model/:id/tree" element={<KuhnTreeView />} />
          <Route path="/model/:id/advanced" element={<AdvancedModelsView />} />
          <Route path="/model/:id/solve" element={<SolverInspectorView />} />
          <Route path="/model/:id/abm" element={<AbmLabView />} />
          <Route path="/model/:id/decision" element={<DecisionSynthesizerView />} />
          <Route path="/model/:id/script" element={<ScriptLabView />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        {showAiModal && <AiScenarioModal onClose={() => setShowAiModal(false)} />}
      </Layout>
    </HashRouter>
  );
}

export default App;
