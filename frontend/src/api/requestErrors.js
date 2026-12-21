
export class RequestRetryRequiredError extends Error {
  constructor() {
    super(
      'Your session has been renewed. Please submit the request again.',
    )

    this.name = 'RequestRetryRequiredError'
  }
}
