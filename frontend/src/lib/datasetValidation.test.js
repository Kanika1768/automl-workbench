
import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  DATASET_FILE_ACCEPT,
  MAX_DATASET_SIZE_MIB,
  MAX_DATASET_SIZE_BYTES,
  MAX_DATASET_FILENAME_LENGTH,
  validateDatasetFile,
} from './datasetValidation'


function makeFile(
  name = 'dataset.csv',
  content = 'feature,target\n1,yes\n',
  type = 'text/csv',
) {
  return new File(
    [content],
    name,
    { type },
  )
}


function makeSizedFile(size) {
  const file = makeFile()

  Object.defineProperty(file, 'size', {
    value: size,
  })

  return file
}


describe('Dataset validation configuration', () => {
  it('uses a 50 MiB upload limit', () => {
    expect(MAX_DATASET_SIZE_MIB).toBe(50)

    expect(MAX_DATASET_SIZE_BYTES).toBe(
      50 * 1024 * 1024,
    )
  })

  it('limits filenames to 255 characters', () => {
    expect(
      MAX_DATASET_FILENAME_LENGTH,
    ).toBe(255)
  })

  it('advertises CSV file selection', () => {
    expect(DATASET_FILE_ACCEPT).toBe(
      '.csv,text/csv',
    )
  })
})


describe('Valid dataset files', () => {
  it('accepts a valid CSV file', () => {
    expect(
      validateDatasetFile(makeFile()),
    ).toBeNull()
  })

  it.each([
    'dataset.CSV',
    'dataset.Csv',
    'customer data.csv',
    'training-data.csv',
    'dataset.v2.csv',
  ])('accepts filename %s', (name) => {
    expect(
      validateDatasetFile(makeFile(name)),
    ).toBeNull()
  })

  it('accepts CSV files without a MIME type', () => {
    expect(
      validateDatasetFile(
        makeFile('dataset.csv', 'x,y\n1,2', ''),
      ),
    ).toBeNull()
  })

  it('accepts CSV files with a generic MIME type', () => {
    expect(
      validateDatasetFile(
        makeFile(
          'dataset.csv',
          'x,y\n1,2',
          'application/octet-stream',
        ),
      ),
    ).toBeNull()
  })
})


describe('Invalid dataset files', () => {
  it.each([
    null,
    undefined,
    {},
    'dataset.csv',
    123,
  ])('rejects non-file input: %s', (value) => {
    expect(
      validateDatasetFile(value),
    ).toBe('Please select a CSV file.')
  })

  it.each([
    'dataset.xlsx',
    'dataset.json',
    'dataset.txt',
    'dataset.pdf',
    'dataset',
    'dataset.csv.exe',
    'dataset.csv.zip',
  ])('rejects unsupported filename %s', (name) => {
    expect(
      validateDatasetFile(makeFile(name)),
    ).toBe('Only CSV files are supported.')
  })

  it('rejects an empty CSV file', () => {
    expect(
      validateDatasetFile(
        makeFile('empty.csv', ''),
      ),
    ).toBe('The selected CSV file is empty.')
  })

  it('rejects an empty filename', () => {
    expect(
      validateDatasetFile(makeFile('')),
    ).toBe(
      'The filename must contain between 1 and 255 characters.',
    )
  })

  it('rejects a whitespace-only filename', () => {
    expect(
      validateDatasetFile(makeFile('   ')),
    ).toBe(
      'The filename must contain between 1 and 255 characters.',
    )
  })
})


describe('Dataset filename boundaries', () => {
  it('accepts a 255-character filename', () => {
    const name = `${'a'.repeat(251)}.csv`

    expect(name.length).toBe(255)

    expect(
      validateDatasetFile(makeFile(name)),
    ).toBeNull()
  })

  it('rejects a 256-character filename', () => {
    const name = `${'a'.repeat(252)}.csv`

    expect(name.length).toBe(256)

    expect(
      validateDatasetFile(makeFile(name)),
    ).toBe(
      'The filename must contain between 1 and 255 characters.',
    )
  })
})


describe('Dataset file size boundaries', () => {
  it('accepts a file below the maximum size', () => {
    expect(
      validateDatasetFile(
        makeSizedFile(MAX_DATASET_SIZE_BYTES - 1),
      ),
    ).toBeNull()
  })

  it('accepts a file exactly at the maximum size', () => {
    expect(
      validateDatasetFile(
        makeSizedFile(MAX_DATASET_SIZE_BYTES),
      ),
    ).toBeNull()
  })

  it('rejects a file one byte above the maximum size', () => {
    expect(
      validateDatasetFile(
        makeSizedFile(MAX_DATASET_SIZE_BYTES + 1),
      ),
    ).toBe(
      'The file exceeds the maximum size of 50 MiB.',
    )
  })

  it('rejects a significantly oversized file', () => {
    expect(
      validateDatasetFile(
        makeSizedFile(100 * 1024 * 1024),
      ),
    ).toBe(
      'The file exceeds the maximum size of 50 MiB.',
    )
  })
})
