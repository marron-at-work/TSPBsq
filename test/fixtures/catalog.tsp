import "typespec-bosque";

using Bosque;

namespace Catalog;

@invariant("$name !== \"\"")
model Item {
  name: string;
}

@pre("name !== \"\"")
@post("$return.name === name")
op lookup(name: string): Item;
