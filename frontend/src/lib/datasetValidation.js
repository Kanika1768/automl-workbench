
export const MAX_DATASET_SIZE_MIB = 50

export const MAX_DATASET_SIZE_BYTES =
  MAX_DATASET_SIZE_MIB * 1024 * 1024

export const MAX_DATASET_FILENAME_LENGTH = 255

export const DATASET_FILE_ACCEPT = '.csv,text/csv'


export function validateDatasetFile(file) {
  if (!(file instanceof File)) {
    return 'Please select a CSV file.'
  }

  const filename = file.name.trim()

  if (
    filename.length === 0 ||
    Array.from(file.name).length >
      MAX_DATASET_FILENAME_LENGTH
  ) {
    return 'The filename must contain between 1 and 255 characters.'
  }

  if (!filename.toLowerCase().endsWith('.csv')) {
    return 'Only CSV files are supported.'
  }

  if (file.size === 0) {
    return 'The selected CSV file is empty.'
  }

  if (file.size > MAX_DATASET_SIZE_BYTES) {
    return `The file exceeds the maximum size of ${MAX_DATASET_SIZE_MIB} MiB.`
  }

  return null
}
