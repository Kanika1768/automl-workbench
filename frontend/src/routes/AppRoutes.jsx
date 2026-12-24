import {
  lazy,
  Suspense,
} from 'react'

import { LoadingState } from '../components/common/LoadingState'

import {
  Routes,
  Route,
} from 'react-router-dom'

import { WorkspaceLayout } from '../components/layout/WorkspaceLayout'

import { OverviewPage } from '../pages/OverviewPage'
import { DatasetsPage } from '../pages/DatasetsPage'
import { ExperimentsPage } from '../pages/ExperimentsPage'
import { ModelsPage } from '../pages/ModelsPage'
import { NotFoundPage } from '../pages/NotFoundPage'

import { LoginPage } from '../pages/auth/LoginPage'
import { RegisterPage } from '../pages/auth/RegisterPage'

import {
  ProtectedRoute,
  PublicOnlyRoute,
} from './AuthGuards'

const DatasetAnalysisPage = lazy(() =>
  import('../pages/DatasetAnalysisPage').then(
    (module) => ({
      default: module.DatasetAnalysisPage,
    }),
  ),
)


const ExperimentDetailsPage = lazy(() =>
  import('../pages/ExperimentDetailsPage').then(
    (module) => ({
      default: module.ExperimentDetailsPage,
    }),
  ),
)


const CreateExperimentPage = lazy(() =>
  import('../pages/CreateExperimentPage').then(
    (module) => ({
      default: module.CreateExperimentPage,
    }),
  ),
)


const EditExperimentPage = lazy(() =>
  import('../pages/EditExperimentPage').then(
    (module) => ({
      default: module.EditExperimentPage,
    }),
  ),
)


const ModelDetailsPage = lazy(() =>
  import('../pages/ModelDetailsPage').then(
    (module) => ({
      default: module.ModelDetailsPage,
    }),
  ),
)


const PredictionsPage = lazy(() =>
  import('../pages/PredictionsPage').then(
    (module) => ({
      default: module.PredictionsPage,
    }),
  ),
)


export function AppRoutes() {
  return (
    <Routes>

      <Route element={<PublicOnlyRoute />}>

        <Route
          path="/login"
          element={<LoginPage />}
        />

        <Route
          path="/register"
          element={<RegisterPage />}
        />

      </Route>


      <Route element={<ProtectedRoute />}>

        <Route element={<WorkspaceLayout />}>

          <Route
            index
            element={<OverviewPage />}
          />

          <Route
            path="datasets"
            element={<DatasetsPage />}
          />
          <Route
            path="datasets/:datasetId/analysis"
            element={
              <Suspense
                fallback={
                  <LoadingState
                    title="Loading analysis workspace..."
                    description="Preparing statistical analysis tools."
                  />
                }
              >
                <DatasetAnalysisPage />
              </Suspense>
            }
          />


          <Route
            path="experiments"
            element={<ExperimentsPage />}
          />

          <Route
            path="experiments/new"
            element={
              <Suspense
                fallback={
                  <LoadingState
                    title="Loading experiment wizard..."
                    description="Preparing the experiment configuration tools."
                  />
                }
              >
                <CreateExperimentPage />
              </Suspense>
            }
          />

          <Route
            path="experiments/:experimentId"
            element={
              <Suspense
                fallback={
                  <LoadingState
                    title="Loading experiment workspace..."
                    description="Preparing the saved experiment configuration."
                  />
                }
              >
                <ExperimentDetailsPage />
              </Suspense>
            }
          />

          <Route
            path="experiments/:experimentId/edit"
            element={
              <Suspense
                fallback={
                  <LoadingState
                    title="Loading experiment editor..."
                    description="Preparing the experiment configuration tools."
                  />
                }
              >
                <EditExperimentPage />
              </Suspense>
            }
          />

          <Route
            path="models"
            element={<ModelsPage />}
          />

          <Route
            path="models/:modelId"
            element={
              <Suspense
                fallback={
                  <LoadingState
                    title="Loading model workspace..."
                    description="Preparing the registered model details."
                  />
                }
              >
                <ModelDetailsPage />
              </Suspense>
            }
          />

          <Route
            path="predictions"
            element={
              <Suspense
                fallback={
                  <LoadingState
                    title="Loading prediction workspace..."
                    description="Preparing the model inference tools."
                  />
                }
              >
                <PredictionsPage />
              </Suspense>
            }
          />
          <Route
            path="*"
            element={<NotFoundPage />}
          />

        </Route>

      </Route>

    </Routes>
  )
}
