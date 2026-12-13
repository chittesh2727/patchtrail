import path from 'path';
import { LanguageParser } from '../types';
import { TypeScriptJavaScriptParser } from './TypeScriptParser';

class ParserRegistry {
  private readonly parsers = new Map<string, LanguageParser>();

  constructor() {
    this.register(new TypeScriptJavaScriptParser());
  }

  public register(parser: LanguageParser): void {
    for (const ext of parser.supportedExtensions) {
      this.parsers.set(ext.toLowerCase(), parser);
    }
  }

  public getParserForFile(filePath: string): LanguageParser | null {
    const ext = path.posix.extname(filePath).toLowerCase();
    return this.parsers.get(ext) ?? null;
  }

  public isSupported(filePath: string): boolean {
    return this.getParserForFile(filePath) !== null;
  }

  public getSupportedExtensions(): string[] {
    return Array.from(this.parsers.keys());
  }
}

export const parserRegistry = new ParserRegistry();
