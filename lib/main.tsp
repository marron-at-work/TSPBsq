import "../dist/index.js";
using TypeSpec.Reflection;

namespace Bosque;

extern dec pre(target: Operation, condition: valueof string);
extern dec post(target: Operation, condition: valueof string);
extern dec invariant(target: Model | Scalar, condition: valueof string);
