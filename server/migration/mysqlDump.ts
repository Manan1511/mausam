export interface MySqlInsertRows {
  table: string
  columns: string[]
  rows: Array<Array<string | null>>
}

type StatementState = 'normal' | 'single' | 'double' | 'backtick' | 'line-comment' | 'block-comment'

function splitStatements(input: string): string[] {
  const statements: string[] = []
  let current = ''
  let state: StatementState = 'normal'

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index] ?? ''
    const next = input[index + 1] ?? ''
    if (state === 'normal') {
      if (char === "'") state = 'single'
      else if (char === '"') state = 'double'
      else if (char === '`') state = 'backtick'
      else if (char === '#' || (char === '-' && next === '-' && /\s/.test(input[index + 2] ?? ''))) {
        state = 'line-comment'
        if (char === '-') index += 1
        current += ' '
        continue
      } else if (char === '/' && next === '*') {
        state = 'block-comment'
        index += 1
        current += ' '
        continue
      } else if (char === ';') {
        if (current.trim()) statements.push(current.trim())
        current = ''
        continue
      }
      current += char
      continue
    }

    if (state === 'line-comment') {
      if (char === '\n' || char === '\r') {
        state = 'normal'
        current += ' '
      }
      continue
    }
    if (state === 'block-comment') {
      if (char === '*' && next === '/') {
        state = 'normal'
        index += 1
        current += ' '
      }
      continue
    }

    current += char
    const quote = state === 'single' ? "'" : state === 'double' ? '"' : '`'
    if ((state === 'single' || state === 'double') && char === '\\') {
      const escaped = input[index + 1]
      if (escaped !== undefined) {
        current += escaped
        index += 1
      }
    } else if (char === quote) {
      if (next === quote) {
        current += next
        index += 1
      } else {
        state = 'normal'
      }
    }
  }

  if (state === 'single' || state === 'double' || state === 'backtick' || state === 'block-comment') {
    throw new TypeError('The MySQL dump ends inside an unterminated SQL value or comment.')
  }
  if (current.trim()) statements.push(current.trim())
  return statements
}

class InsertParser {
  private index = 0

  constructor(private readonly sql: string) {}

  parse(): MySqlInsertRows | null {
    this.skipWhitespace()
    const start = this.index
    if (!this.consumeKeyword('INSERT')) return null
    this.skipWhitespace()
    if (this.consumeKeyword('IGNORE')) this.skipWhitespace()
    if (!this.consumeKeyword('INTO')) throw new TypeError('Unsupported INSERT statement; expected INTO.')
    this.skipWhitespace()

    const firstName = this.readIdentifier('table name')
    this.skipWhitespace()
    let table = firstName
    if (this.consume('.')) {
      this.skipWhitespace()
      table = this.readIdentifier('table name')
      this.skipWhitespace()
      if (this.consume('.')) throw new TypeError('MySQL dump table name has too many qualifiers.')
    }
    if (!/^[a-z][a-z0-9_]{0,62}$/i.test(table)) throw new TypeError('Unsafe MySQL dump table name.')

    if (!this.consume('(')) throw new TypeError('MySQL dump INSERT requires an explicit column list.')
    const columns: string[] = []
    do {
      this.skipWhitespace()
      columns.push(this.readIdentifier('column name'))
      this.skipWhitespace()
      if (this.consume(')')) break
      if (!this.consume(',')) throw new TypeError('Malformed MySQL dump INSERT column list.')
    } while (true) // eslint-disable-line no-constant-condition
    if (!columns.length || new Set(columns).size !== columns.length) throw new TypeError('MySQL dump INSERT has empty or duplicate columns.')
    if (columns.some((column) => !/^[a-z][a-z0-9_]{0,62}$/i.test(column))) throw new TypeError('Unsafe MySQL dump column name.')

    this.skipWhitespace()
    if (!this.consumeKeyword('VALUES')) throw new TypeError('Only literal VALUES inserts are supported in a MySQL dump.')
    const rows: Array<Array<string | null>> = []
    do {
      this.skipWhitespace()
      if (!this.consume('(')) break
      const row: Array<string | null> = []
      do {
        this.skipWhitespace()
        row.push(this.readValue())
        this.skipWhitespace()
        if (this.consume(')')) break
        if (!this.consume(',')) throw new TypeError('Malformed MySQL dump INSERT row.')
      } while (true) // eslint-disable-line no-constant-condition
      if (row.length !== columns.length) throw new TypeError('MySQL dump INSERT row does not match its explicit column list.')
      rows.push(row)
      this.skipWhitespace()
      if (!this.consume(',')) break
    } while (true) // eslint-disable-line no-constant-condition

    if (!rows.length) throw new TypeError('MySQL dump INSERT contains no rows.')
    this.skipWhitespace()
    if (this.index !== this.sql.length) {
      throw new TypeError(`Unsupported MySQL dump INSERT suffix near: ${this.sql.slice(this.index, this.index + 32)}`)
    }
    if (this.index === start) return null
    return { table, columns, rows }
  }

  private skipWhitespace(): void {
    while (/\s/.test(this.sql[this.index] ?? '')) this.index += 1
  }

  private consume(value: string): boolean {
    if (!this.sql.startsWith(value, this.index)) return false
    this.index += value.length
    return true
  }

  private consumeKeyword(keyword: string): boolean {
    const candidate = this.sql.slice(this.index, this.index + keyword.length)
    if (candidate.toUpperCase() !== keyword) return false
    const next = this.sql[this.index + keyword.length] ?? ''
    if (next && /[a-z0-9_$]/i.test(next)) return false
    this.index += keyword.length
    return true
  }

  private readIdentifier(label: string): string {
    const quoted = this.consume('`')
    const start = this.index
    if (quoted) {
      while (this.index < this.sql.length) {
        if (this.sql[this.index] === '`') {
          const value = this.sql.slice(start, this.index)
          this.index += 1
          if (this.sql[this.index] === '`') {
            throw new TypeError(`Escaped backticks are not supported in MySQL dump ${label}s.`)
          }
          if (!value) throw new TypeError(`Empty MySQL dump ${label}.`)
          return value
        }
        this.index += 1
      }
      throw new TypeError(`Unterminated MySQL dump ${label}.`)
    }
    while (/[a-z0-9_$]/i.test(this.sql[this.index] ?? '')) this.index += 1
    const value = this.sql.slice(start, this.index)
    if (!value) throw new TypeError(`Invalid MySQL dump ${label}.`)
    return value
  }

  private readValue(): string | null {
    const quote = this.sql[this.index]
    if (quote === "'" || quote === '"') return this.readString(quote)
    if (this.consumeKeyword('NULL')) return null
    const rest = this.sql.slice(this.index)
    const number = rest.match(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/)
    if (number) {
      this.index += number[0].length
      const next = this.sql[this.index] ?? ''
      if (next && /[a-z0-9_.]/i.test(next)) throw new TypeError('Unsupported expression in MySQL dump value.')
      return number[0]
    }
    throw new TypeError('Unsupported value in MySQL dump INSERT; expected a quoted string, number, or NULL.')
  }

  private readString(quote: "'" | '"'): string {
    this.index += 1
    let output = ''
    while (this.index < this.sql.length) {
      const char = this.sql[this.index] ?? ''
      this.index += 1
      if (char === '\\') {
        const escaped = this.sql[this.index]
        if (escaped === undefined) throw new TypeError('Unterminated escape in MySQL dump value.')
        this.index += 1
        const escapes: Record<string, string> = {
          '0': '\0', b: '\b', n: '\n', r: '\r', t: '\t', Z: '\x1a',
          '\\': '\\', "'": "'", '"': '"',
        }
        output += escapes[escaped] ?? escaped
        continue
      }
      if (char === quote) {
        if (this.sql[this.index] === quote) {
          output += quote
          this.index += 1
          continue
        }
        return output
      }
      output += char
    }
    throw new TypeError('Unterminated quoted MySQL dump value.')
  }
}

export function parseMySqlDump(dump: string): MySqlInsertRows[] {
  if (typeof dump !== 'string') throw new TypeError('MySQL dump must be decoded text.')
  if (Buffer.byteLength(dump, 'utf8') > 512 * 1024 * 1024) throw new RangeError('MySQL dump exceeds the 512 MiB import limit.')
  const inserts: MySqlInsertRows[] = []
  for (const statement of splitStatements(dump)) {
    const parsed = new InsertParser(statement).parse()
    if (parsed) inserts.push(parsed)
  }
  return inserts
}
