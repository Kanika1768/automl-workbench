
export const MAX_CATEGORICAL_VALUE_LENGTH = 10_000

const NUMERICAL_PATTERN =
  /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/

/**
 * Create an independent input state for every
 * feature required by the registered model.
 */
export function createInitialPredictionInputs(
  features,
) {
  return Object.fromEntries(
    features.map((feature) => [
      feature.name,
      {
        value: '',
        missing: false,
      },
    ]),
  )
}

/**
 * Convert a user-entered value into the exact
 * primitive type required by the model schema.
 */
export function parsePredictionFeatureValue(
  feature,
  input,
) {
  if (
    !input ||
    typeof input !== 'object'
  ) {
    return {
      value: null,
      error: 'A feature value is required.',
    }
  }

  if (input.missing === true) {
    if (!feature.nullable) {
      return {
        value: null,
        error: 'This feature cannot be missing.',
      }
    }

    return {
      value: null,
      error: null,
    }
  }

  const rawValue = input.value

  if (feature.feature_type === 'numerical') {
    if (typeof rawValue !== 'string') {
      return {
        value: null,
        error: 'Enter a valid numerical value.',
      }
    }

    const normalizedValue = rawValue.trim()

    if (normalizedValue.length === 0) {
      return {
        value: null,
        error:
          'Enter a number or mark this feature as missing.',
      }
    }

    if (
      !NUMERICAL_PATTERN.test(normalizedValue)
    ) {
      return {
        value: null,
        error: 'Enter a valid numerical value.',
      }
    }

    const value = Number(normalizedValue)

    if (!Number.isFinite(value)) {
      return {
        value: null,
        error: 'Enter a finite numerical value.',
      }
    }

    return {
      value,
      error: null,
    }
  }

  if (feature.feature_type === 'categorical') {
    if (typeof rawValue !== 'string') {
      return {
        value: null,
        error: 'Enter a valid categorical value.',
      }
    }

    if (
      Array.from(rawValue).length >
      MAX_CATEGORICAL_VALUE_LENGTH
    ) {
      return {
        value: null,
        error:
          `Categorical values cannot exceed ${MAX_CATEGORICAL_VALUE_LENGTH.toLocaleString('en-US')} characters.`,
      }
    }

    return {
      value: rawValue,
      error: null,
    }
  }

  if (feature.feature_type === 'boolean') {
    if (rawValue === 'true') {
      return {
        value: true,
        error: null,
      }
    }

    if (rawValue === 'false') {
      return {
        value: false,
        error: null,
      }
    }

    return {
      value: null,
      error:
        'Select True, False or mark this feature as missing.',
    }
  }

  return {
    value: null,
    error: 'Unsupported feature type.',
  }
}

/**
 * Validate all model inputs and construct a
 * prediction record in the model's feature order.
 */
export function validatePredictionInputs(
  features,
  inputs,
) {
  const record = Object.create(null)
  const errors = Object.create(null)

  for (const feature of features) {
    const input = Object.hasOwn(
      inputs,
      feature.name,
    )
      ? inputs[feature.name]
      : undefined

    const {
      value,
      error,
    } = parsePredictionFeatureValue(
      feature,
      input,
    )

    if (error) {
      errors[feature.name] = error
    } else {
      record[feature.name] = value
    }
  }

  const isValid =
    Object.keys(errors).length === 0

  return {
    isValid,

    features:
      isValid ? record : null,

    errors,
  }
}
