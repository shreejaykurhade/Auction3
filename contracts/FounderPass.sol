// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { ERC721 } from '@openzeppelin/contracts/token/ERC721/ERC721.sol';
import { Base64 } from '@openzeppelin/contracts/utils/Base64.sol';

contract FounderPass is ERC721 {
    constructor() ERC721('Auction3 Catalogue', 'A3CAT') {
        for (uint256 id = 1; id <= 10; ++id) _mint(msg.sender, id);
    }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        string[10] memory names = [
            'Steel Road Bike, 56 cm', 'Xiaomi M365 Electric Scooter', 'Canon AE-1 Film Camera, 50mm f/1.8',
            'Fender Stratocaster Deluxe Player', 'Mechanical Keyboard, Hot-Swap', 'Raspberry Pi 5 Agent Node, 8 GB',
            'ThinkPad X1 Carbon, Gen 5', 'Market-Making Bot: Source Code and License',
            'Agent README Pack: 12 AGENTS.md Files', 'Ammonite Fossil, Polished'
        ];
        return string.concat('data:application/json;base64,', Base64.encode(bytes(string.concat(
            '{"name":"', names[tokenId - 1], '","description":"A sample Auction3 catalogue token on Sepolia, for testing listings. It carries no ownership of the item."}'
        ))));
    }
}
