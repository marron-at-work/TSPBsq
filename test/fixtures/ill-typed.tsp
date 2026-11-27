import "typespec-bosque";

using Bosque;

namespace Example;

@pre("word")
op bad(word: string): string;
