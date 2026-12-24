import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  getModelDownloadFilename,
  saveModelArtifact,
} from './modelDownload'


const MODEL_ID =
  '11111111-1111-4111-8111-111111111111'

const ARTIFACT_FILENAME =
  'random_forest_v1_11111111111141118111111111111111.joblib'

const FALLBACK_FILENAME =
  `model_${MODEL_ID}.joblib`

const OBJECT_URL =
  'blob:http://127.0.0.1:5173/test-artifact'


// ============================================================
// Safe artifact filename extraction
// ============================================================

describe('getModelDownloadFilename', () => {
  it('extracts a quoted backend artifact filename', () => {
    expect(
      getModelDownloadFilename(
        `attachment; filename="${ARTIFACT_FILENAME}"`,
        MODEL_ID,
      ),
    ).toBe(ARTIFACT_FILENAME)
  })


  it('extracts an unquoted artifact filename', () => {
    expect(
      getModelDownloadFilename(
        `attachment; filename=${ARTIFACT_FILENAME}`,
        MODEL_ID,
      ),
    ).toBe(ARTIFACT_FILENAME)
  })


  it('handles case-insensitive filename parameters', () => {
    expect(
      getModelDownloadFilename(
        `attachment; FILENAME="${ARTIFACT_FILENAME}"`,
        MODEL_ID,
      ),
    ).toBe(ARTIFACT_FILENAME)
  })


  it.each([
    null,
    undefined,
    '',
    'attachment',
    'attachment; filename=""',
  ])(
    'uses a fallback for missing filename information: %s',
    (contentDisposition) => {
      expect(
        getModelDownloadFilename(
          contentDisposition,
          MODEL_ID,
        ),
      ).toBe(FALLBACK_FILENAME)
    },
  )


  it.each([
    '../unsafe.joblib',
    '../../unsafe.joblib',
    '/tmp/unsafe.joblib',
    'folder\\unsafe.joblib',
    'model.exe',
    'model.joblib.exe',
    'model with spaces.joblib',
    'model<script>.joblib',
  ])(
    'rejects an unsafe artifact filename: %s',
    (filename) => {
      expect(
        getModelDownloadFilename(
          `attachment; filename="${filename}"`,
          MODEL_ID,
        ),
      ).toBe(FALLBACK_FILENAME)
    },
  )


  it('sanitizes the fallback model identifier', () => {
    expect(
      getModelDownloadFilename(
        null,
        '../model-123',
      ),
    ).toBe('model_model-123.joblib')
  })


  it('uses a generic fallback when the identifier is empty', () => {
    expect(
      getModelDownloadFilename(null, ''),
    ).toBe('model_artifact.joblib')
  })
})


// ============================================================
// Browser artifact download
// ============================================================

describe('saveModelArtifact', () => {
  let createObjectURL
  let revokeObjectURL
  let anchorClick


  beforeEach(() => {
    vi.useFakeTimers()

    createObjectURL =
      vi.fn().mockReturnValue(OBJECT_URL)

    revokeObjectURL = vi.fn()

    vi.stubGlobal(
      'URL',
      class extends URL {
        static createObjectURL = createObjectURL

        static revokeObjectURL = revokeObjectURL
      },
    )

    anchorClick = vi
      .spyOn(
        HTMLAnchorElement.prototype,
        'click',
      )
      .mockImplementation(() => {})
  })


  afterEach(() => {
    vi.runOnlyPendingTimers()

    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })


  function makeArtifact() {
    return new Blob(
      ['serialized-model-artifact'],
      {
        type: 'application/octet-stream',
      },
    )
  }


  it('creates a browser object URL for the artifact', () => {
    const blob = makeArtifact()

    saveModelArtifact(
      blob,
      ARTIFACT_FILENAME,
    )

    expect(
      createObjectURL,
    ).toHaveBeenCalledExactlyOnceWith(blob)
  })


  it('initiates a download with the expected filename', () => {
    anchorClick.mockImplementation(function () {
      expect(this.href).toBe(OBJECT_URL)

      expect(this.download).toBe(
        ARTIFACT_FILENAME,
      )

      expect(this.isConnected).toBe(true)
    })

    saveModelArtifact(
      makeArtifact(),
      ARTIFACT_FILENAME,
    )

    expect(anchorClick).toHaveBeenCalledTimes(1)
  })


  it('removes the temporary download link', () => {
    saveModelArtifact(
      makeArtifact(),
      ARTIFACT_FILENAME,
    )

    expect(
      document.querySelector(
        `a[download="${ARTIFACT_FILENAME}"]`,
      ),
    ).toBeNull()
  })


  it('revokes the temporary object URL after the cleanup delay', () => {
    saveModelArtifact(
      makeArtifact(),
      ARTIFACT_FILENAME,
    )

    expect(
      revokeObjectURL,
    ).not.toHaveBeenCalled()

    vi.advanceTimersByTime(999)

    expect(
      revokeObjectURL,
    ).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)

    expect(
      revokeObjectURL,
    ).toHaveBeenCalledExactlyOnceWith(
      OBJECT_URL,
    )
  })


  it.each([
    null,
    undefined,
    'not-a-blob',
    {},
  ])(
    'rejects an invalid artifact: %s',
    (artifact) => {
      expect(() => {
        saveModelArtifact(
          artifact,
          ARTIFACT_FILENAME,
        )
      }).toThrow(TypeError)

      expect(
        createObjectURL,
      ).not.toHaveBeenCalled()

      expect(
        anchorClick,
      ).not.toHaveBeenCalled()
    },
  )


  it('rejects an empty artifact', () => {
    expect(() => {
      saveModelArtifact(
        new Blob([]),
        ARTIFACT_FILENAME,
      )
    }).toThrow(
      'Invalid or empty model artifact.',
    )

    expect(
      createObjectURL,
    ).not.toHaveBeenCalled()
  })


  it.each([
    '',
    null,
    '../unsafe.joblib',
    'model.exe',
  ])(
    'rejects an invalid download filename: %s',
    (filename) => {
      expect(() => {
        saveModelArtifact(
          makeArtifact(),
          filename,
        )
      }).toThrow(
        'Invalid model artifact filename.',
      )

      expect(
        createObjectURL,
      ).not.toHaveBeenCalled()
    },
  )


  it('cleans up resources when download initiation fails', () => {
    anchorClick.mockImplementation(() => {
      throw new Error('Download failed')
    })

    expect(() => {
      saveModelArtifact(
        makeArtifact(),
        ARTIFACT_FILENAME,
      )
    }).toThrow('Download failed')

    expect(
      document.querySelector(
        `a[download="${ARTIFACT_FILENAME}"]`,
      ),
    ).toBeNull()

    vi.advanceTimersByTime(1000)

    expect(
      revokeObjectURL,
    ).toHaveBeenCalledExactlyOnceWith(
      OBJECT_URL,
    )
  })
})