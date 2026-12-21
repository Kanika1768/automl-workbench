
import {
  beforeEach,
  afterEach,
  vi,
} from 'vitest'


export const DATASET_ID =
  '123e4567-e89b-12d3-a456-426614174000'


export function makeDataset(overrides = {}) {
  return {
    id: DATASET_ID,
    name: 'customer_churn',
    original_filename: 'customer_churn.csv',
    row_count: 100,
    column_count: 4,
    file_size_bytes: 2048,
    column_names: [
      'age',
      'churn',
      'income',
      'active',
    ],
    column_types: {
      age: 'int64',
      churn: 'object',
      income: 'float64',
      active: 'bool',
    },
    sha256_checksum: 'a'.repeat(64),
    created_at: '2026-12-20T10:00:00Z',
    updated_at: '2026-12-20T10:00:00Z',
    ...overrides,
  }
}


export function makePreview(overrides = {}) {
  return {
    dataset_id: DATASET_ID,
    columns: [
      'age',
      'churn',
      'income',
      'active',
    ],
    rows: [
      [25, 'yes', 45000, true],
      [40, 'no', null, false],
      [32, '', 0, true],
    ],
    total_rows: 100,
    preview_rows: 3,
    ...overrides,
  }
}


export function makeDatasetList(
  datasets = [makeDataset()],
  overrides = {},
) {
  return {
    datasets,
    total: datasets.length,
    limit: 20,
    offset: 0,
    ...overrides,
  }
}


export function makeCsvFile(
  name = 'customer_churn.csv',
  content = 'age,churn\n25,yes\n40,no\n',
) {
  return new File(
    [content],
    name,
    { type: 'text/csv' },
  )
}


export function makeApiError(status, detail) {
  return {
    isAxiosError: true,
    response: {
      status,
      data: { detail },
    },
  }
}


export function createDeferred() {
  let resolve
  let reject

  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })

  return { promise, resolve, reject }
}


export function mockNativeDialogs() {
  let originalShowModal
  let originalClose

  beforeEach(() => {
    const prototype = HTMLDialogElement.prototype

    originalShowModal =
      Object.getOwnPropertyDescriptor(
        prototype,
        'showModal',
      )

    originalClose =
      Object.getOwnPropertyDescriptor(
        prototype,
        'close',
      )

    Object.defineProperty(prototype, 'showModal', {
      configurable: true,
      writable: true,
      value: vi.fn(function () {
        this.setAttribute('open', '')
      }),
    })

    Object.defineProperty(prototype, 'close', {
      configurable: true,
      writable: true,
      value: vi.fn(function () {
        this.removeAttribute('open')
      }),
    })
  })

  afterEach(() => {
    const prototype = HTMLDialogElement.prototype

    if (originalShowModal) {
      Object.defineProperty(
        prototype,
        'showModal',
        originalShowModal,
      )
    } else {
      delete prototype.showModal
    }

    if (originalClose) {
      Object.defineProperty(
        prototype,
        'close',
        originalClose,
      )
    } else {
      delete prototype.close
    }
  })
}
