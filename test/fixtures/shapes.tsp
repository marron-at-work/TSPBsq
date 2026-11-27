import "typespec-bosque";

using Bosque;

model GlobalItem {
  flag: boolean;
}

namespace Catalog {
  @minValue(1)
  @maxValue(5)
  @invariant("$value !== 3n")
  scalar Rating extends uint8;

  @minValue(2)
  @invariant("$value !== 4n")
  scalar RefinedRating extends Rating;

  model Shared {
    @maxValueExclusive(5)
    score: Rating;
  }

  @invariant("$unrestricted.value <= 255n")
  @invariant("$later.flag")
  model Order {
    ...Shared;
    unrestricted: uint8;
    another: Rating;
    later: Later;
    shipTo: @invariant("$city !== \"\"") model { city: string; };
  }

  model OrderShipTo {}

  model Later {
    flag: boolean;
    order: Order;
  }

  model Recursive {
    child: Recursive;
  }

  enum State { newItem, Waiting, Z }
  union Answer { text: string, otherText: string, flag: boolean }

  model Amounts {
    first: int8;
    second: int16;
    third: int32;
    fourth: int64;
    fifth: uint16;
    sixth: uint32;
    seventh: uint64;
    eighth: safeint;
  }

  namespace Details {
    @pre("word !== \"\"")
    @post("$return.flag")
    @pre(" enabled ")
    @post("!$return.flag |\n          enabled")
    op find(word: string, enabled: boolean, @minValue(2) score: Rating): GlobalItem;

    op capture(value: { id: string; }): { recordId: string; };
    op ping(): void;

    namespace Nested {
      model SeeOrder {
        order: Order;
        extra: Other.External;
      }
    }
  }
}

namespace Other {
  model External {
    state: Catalog.State;
    nested: Catalog.Details.Nested.SeeOrder;
  }
}
