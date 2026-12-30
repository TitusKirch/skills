class Attempt {
  constructor(row) {
    this.row = { ...row };
  }

  update(patch) {
    const row = { ...this.row, ...patch };
    this.row = row;
  }

  snapshot() {
    return { ...this.row };
  }

  retry() {
    if (!this.row.failed) throw new RangeError();
    return new Attempt({
      ...this.row,
      attempt: this.row.attempt + 1,
      running: true,
      failed: false
    });
  }
}

module.exports = Attempt;
