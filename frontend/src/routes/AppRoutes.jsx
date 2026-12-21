
import { Route, Routes } from 'react-router-dom'

import { WorkspaceLayout } from '../components/layout/WorkspaceLayout'

import { OverviewPage } from '../pages/OverviewPage'
import { DatasetsPage } from '../pages/DatasetsPage'
import { ExperimentsPage } from '../pages/ExperimentsPage'
import { ModelsPage } from '../pages/ModelsPage'
import { PredictionsPage } from '../pages/PredictionsPage'
import { NotFoundPage } from '../pages/NotFoundPage'

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<WorkspaceLayout />}>
        <Route index element={<OverviewPage />} />

        <Route
          path="datasets"
          element={<DatasetsPage />}
        />

        <Route
          path="experiments"
          element={<ExperimentsPage />}
        />

        <Route
          path="models"
          element={<ModelsPage />}
        />

        <Route
          path="predictions"
          element={<PredictionsPage />}
        />

        <Route
          path="*"
          element={<NotFoundPage />}
        />
      </Route>
    </Routes>
  )
}
